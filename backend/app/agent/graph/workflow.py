from langgraph.graph import END, START, StateGraph

from app.agent.graph.nodes import (
    generate_and_run_pandas,
    generate_and_run_sql,
    plan_and_execute,
    route_after_planner,
    run_anomaly_pipeline,
    run_forecast_pipeline,
    should_retry_pandas,
    should_retry_sql,
    synthesize_response,
)
from app.agent.state.agent_state import AgentState


def build_analyst_graph():
    """Compile the optimized LangGraph state machine (Planner+Executor -> Optional Retry -> Synthesizer)."""
    graph = StateGraph(AgentState)

    graph.add_node("planner", plan_and_execute)
    graph.add_node("sql_node", generate_and_run_sql)
    graph.add_node("pandas_node", generate_and_run_pandas)
    graph.add_node("anomaly_node", run_anomaly_pipeline)
    graph.add_node("forecast_node", run_forecast_pipeline)
    graph.add_node("synthesize_node", synthesize_response)

    graph.add_edge(START, "planner")
    graph.add_conditional_edges(
        "planner",
        route_after_planner,
        {
            "sql_node": "sql_node",
            "pandas_node": "pandas_node",
            "anomaly_node": "anomaly_node",
            "forecast_node": "forecast_node",
            "synthesize_node": "synthesize_node",
        },
    )
    graph.add_conditional_edges(
        "sql_node",
        should_retry_sql,
        {"retry_sql": "sql_node", "synthesize": "synthesize_node"},
    )
    graph.add_conditional_edges(
        "pandas_node",
        should_retry_pandas,
        {"retry_pandas": "pandas_node", "synthesize": "synthesize_node"},
    )
    graph.add_edge("anomaly_node", "synthesize_node")
    graph.add_edge("forecast_node", "synthesize_node")
    graph.add_edge("synthesize_node", END)

    return graph.compile()


analyst_graph = build_analyst_graph()
