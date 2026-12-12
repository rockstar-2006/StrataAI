import hashlib
import json
import time
import uuid
from collections.abc import AsyncGenerator
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.graph.workflow import analyst_graph
from app.core.cache.redis import cache_get_json, cache_set_json
from app.core.database.postgres import AsyncSessionLocal, get_db
from app.core.logging.logger import get_logger
from app.core.security.auth import get_optional_user, verify_session_access
from app.models.db.dataset import DatasetRecord
from app.models.db.message import MessageRecord
from app.models.db.user import User
from app.models.schemas.chat_schema import ChatRequest, FeedbackRequest, MessageOut
from app.services.profiling.join_detector import detect_join_keys

logger = get_logger(__name__)
router = APIRouter(prefix="/api/sessions/{session_id}", tags=["chat"])


def _sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.get("/messages", response_model=list[MessageOut])
async def get_messages(
    session_id: UUID,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    await verify_session_access(session_id, user, db)
    res = await db.execute(
        select(MessageRecord)
        .where(MessageRecord.session_id == session_id)
        .order_by(MessageRecord.created_at)
    )
    return [MessageOut.model_validate(m, from_attributes=True) for m in res.scalars().all()]


@router.post("/chat/stream")
async def stream_chat(
    session_id: UUID,
    payload: ChatRequest,
    x_llm_provider: str | None = Header(default=None),
    x_llm_model: str | None = Header(default=None),
    x_llm_api_key: str | None = Header(default=None),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Stream agentic reasoning steps, SQL/Pandas code, charts, and final insights via SSE."""
    await verify_session_access(session_id, user, db)
    if user is not None and user.credits <= 0:
        raise HTTPException(
            status_code=402,
            detail="Insufficient analysis credits (0 remaining). Please top up your workspace credits.",
        )

    ds_res = await db.execute(select(DatasetRecord).where(DatasetRecord.session_id == session_id))
    all_datasets = ds_res.scalars().all()
    if not all_datasets:
        raise HTTPException(status_code=400, detail="Please upload at least one CSV dataset first.")

    datasets = (
        [d for d in all_datasets if d.id == payload.active_dataset_id]
        if payload.active_dataset_id
        else all_datasets
    )
    if not datasets:
        raise HTTPException(status_code=404, detail="Selected dataset not found in this session.")

    schema_cards = [d.schema_card for d in datasets]
    table_paths = {d.table_name: d.parquet_path for d in datasets}
    joins = [
        j.model_dump() if hasattr(j, "model_dump") else j
        for j in detect_join_keys(schema_cards)
    ]

    hist_res = await db.execute(
        select(MessageRecord)
        .where(MessageRecord.session_id == session_id)
        .order_by(MessageRecord.created_at.desc())
        .limit(6)
    )
    recent_msgs = list(reversed(hist_res.scalars().all()))
    history_ctx = [{"role": m.role, "content": m.content} for m in recent_msgs]
    last_sql = next((m.generated_sql for m in reversed(recent_msgs) if m.generated_sql), None)

    user_msg = MessageRecord(session_id=session_id, role="user", content=payload.prompt)
    db.add(user_msg)
    await db.commit()

    cache_payload = json.dumps(
        {"p": payload.prompt, "t": sorted(table_paths.keys()), "l": last_sql or ""},
        sort_keys=True,
    )
    cache_key = f"analyst:v1:{session_id}:{hashlib.sha256(cache_payload.encode()).hexdigest()}"

    async def event_generator() -> AsyncGenerator[str, None]:
        trace_id = str(uuid.uuid4())
        t0 = time.perf_counter()

        yield _sse_event("status", {"step": "context", "message": "Assembling schema context & join keys..."})

        cached = await cache_get_json(cache_key)
        if cached:
            yield _sse_event("status", {"step": "cache", "message": "Loaded verified result from Redis cache."})
            final_state = cached
        else:
            initial_state = {
                "trace_id": trace_id,
                "session_id": str(session_id),
                "prompt": payload.prompt,
                "schema_cards": schema_cards,
                "suggested_joins": joins,
                "table_paths": table_paths,
                "history": history_ctx,
                "last_sql": last_sql,
                "llm_override": {
                    "provider": x_llm_provider,
                    "model": x_llm_model,
                    "api_key": x_llm_api_key,
                }
                if (x_llm_provider or x_llm_model or x_llm_api_key)
                else None,
            }

            final_state = dict(initial_state)
            try:
                async for event in analyst_graph.astream(initial_state):
                    for node_name, node_out in event.items():
                        final_state.update(node_out)
                        step_msg = {
                            "planner": f"Planned {node_out.get('intent', 'ANALYTICAL_SQL')} & executed query",
                            "router": f"Routed to {node_out.get('intent', 'ANALYTICAL_SQL')} pipeline",
                            "sql_node": "Repaired & executed DuckDB SQL query",
                            "pandas_node": "Repaired & executed sandboxed Pandas script",
                            "anomaly_node": "Completed Modified Z-Score, IQR & IsolationForest scan",
                            "forecast_node": "Computed linear trend forecast & 95% confidence bounds",
                            "synthesize_node": "Synthesizing grounded insights & interactive chart",
                        }.get(node_name, f"Completed {node_name}")
                        yield _sse_event("status", {"step": node_name, "message": step_msg})

                if not final_state.get("execution_error"):
                    await cache_set_json(cache_key, final_state, ttl_seconds=900)
            except Exception as exc:
                logger.exception("agent_stream_failed", trace_id=trace_id, error=str(exc))
                err_low = str(exc).lower()
                if "rate" in err_low or "429" in err_low or "quota" in err_low:
                    friendly = "AI provider rate limit reached. Please wait a few seconds and try again."
                elif "api_key" in err_low or "401" in err_low or "auth" in err_low:
                    friendly = "Invalid or missing LLM API key. Check your Model & API Key settings."
                elif "timeout" in err_low:
                    friendly = "The query timed out. Try filtering your dataset or simplifying the question."
                else:
                    friendly = "We couldn't complete this analysis due to a temporary processing error. Please try again."
                yield _sse_event("error", {"message": friendly})
                return

        total_ms = round((time.perf_counter() - t0) * 1000, 1)
        trace_meta = final_state.get("trace_meta", {})
        trace_meta["total_ms"] = total_ms

        async with AsyncSessionLocal() as save_db:
            assistant_msg = MessageRecord(
                session_id=session_id,
                role="assistant",
                content=final_state.get("answer_markdown", "No response generated."),
                intent=final_state.get("intent"),
                reasoning_steps=final_state.get("reasoning_steps", []),
                generated_sql=final_state.get("generated_sql"),
                generated_pandas=final_state.get("generated_pandas"),
                chart_spec=final_state.get("chart_spec"),
                anomaly_report=final_state.get("anomaly_report"),
                trace_meta=trace_meta,
            )
            save_db.add(assistant_msg)
            credits_remaining: int | None = None
            if user is not None:
                u_res = await save_db.execute(select(User).where(User.id == user.id))
                db_user = u_res.scalar_one_or_none()
                if db_user is not None:
                    credit_cost = (
                        2
                        if final_state.get("intent") in ("ANOMALY_DETECTION", "FORECASTING")
                        else 1
                    )
                    db_user.credits = max(0, db_user.credits - credit_cost)
                    credits_remaining = db_user.credits
            await save_db.commit()
            await save_db.refresh(assistant_msg)

            out_payload = MessageOut.model_validate(assistant_msg, from_attributes=True).model_dump()

        yield _sse_event("result", out_payload)
        yield _sse_event(
            "done",
            {"trace_id": trace_id, "total_ms": total_ms, "credits_remaining": credits_remaining},
        )

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/messages/{message_id}/feedback")
async def submit_feedback(
    session_id: UUID,
    message_id: UUID,
    payload: FeedbackRequest,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Persist thumbs-up / thumbs-down feedback on an assistant message."""
    await verify_session_access(session_id, user, db)
    res = await db.execute(
        select(MessageRecord).where(
            MessageRecord.id == message_id,
            MessageRecord.session_id == session_id,
        )
    )
    msg = res.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    meta = dict(msg.trace_meta or {})
    meta["feedback"] = payload.rating
    msg.trace_meta = meta
    await db.commit()
    return {"status": "saved", "rating": payload.rating}
