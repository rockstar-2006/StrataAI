import time
from typing import Literal

from fastapi import APIRouter
from langchain_core.messages import HumanMessage
from pydantic import BaseModel

from app.agent.llm.provider import LLMOverride, get_llm

router = APIRouter(prefix="/api/llm", tags=["llm"])


class LLMTestRequest(BaseModel):
    provider: Literal["openai", "gemini", "anthropic", "groq"]
    model: str
    api_key: str


@router.post("/test")
async def test_llm_connection(payload: LLMTestRequest) -> dict:
    """Test a user-supplied LLM provider, model name, and API key live."""
    t0 = time.perf_counter()
    try:
        llm = get_llm(
            temperature=0.0,
            override=LLMOverride(
                provider=payload.provider,
                model=payload.model.strip(),
                api_key=payload.api_key.strip(),
            ),
        )
        res = await llm.ainvoke([HumanMessage(content="Reply with exactly: OK")])
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "ok": True,
            "latency_ms": latency_ms,
            "reply": str(res.content)[:120],
        }
    except Exception as exc:
        return {
            "ok": False,
            "error": str(exc),
        }
