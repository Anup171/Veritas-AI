"""LangGraph workflow definition and execution entry point."""

import logging
from typing import Any, Dict

from langgraph.graph import END, START, StateGraph

from src.agents import (
    ReportWriter,
    ResearchPlanner,
    ResearchSearcher,
    ResearchSynthesizer,
)
from src.config import config
from src.state import ResearchState
from src.utils.cache import ResearchCache

logger = logging.getLogger(__name__)


def create_research_graph():
    """Compile the Plan -> Search -> Synthesize -> Write research workflow."""
    planner = ResearchPlanner()
    searcher = ResearchSearcher()
    synthesizer = ResearchSynthesizer()
    writer = ReportWriter(citation_style=config.citation_style)

    workflow = StateGraph(ResearchState)
    workflow.add_node("plan", planner.plan)
    workflow.add_node("search", searcher.search)
    workflow.add_node("synthesize", synthesizer.synthesize)
    workflow.add_node("write_report", writer.write_report)

    workflow.add_edge(START, "plan")

    def after_plan(state: ResearchState) -> str:
        if state.error or not state.plan or not state.plan.search_queries:
            return END
        return "search"

    def after_search(state: ResearchState) -> str:
        if state.error or not state.search_results:
            return END
        return "synthesize"

    def after_synthesize(state: ResearchState) -> str:
        if state.error or not state.key_findings:
            return END
        return "write_report"

    workflow.add_conditional_edges("plan", after_plan, {"search": "search", END: END})
    workflow.add_conditional_edges("search", after_search, {"synthesize": "synthesize", END: END})
    workflow.add_conditional_edges("synthesize", after_synthesize, {"write_report": "write_report", END: END})
    workflow.add_edge("write_report", END)

    return workflow.compile()


async def run_research(topic: str, verbose: bool = True, use_cache: bool = True) -> Dict[str, Any]:
    """Run the research workflow for CLI execution."""
    cache = ResearchCache()
    if use_cache:
        cached = cache.get(topic)
        if cached:
            return cached

    graph = create_research_graph()
    final_state = await graph.ainvoke(ResearchState(research_topic=topic))
    if use_cache and not final_state.get("error"):
        cache.set(topic, final_state)
    if verbose and final_state.get("final_report"):
        logger.info("Report generated: %d characters", len(final_state["final_report"]))
    return final_state
