"""LangGraph workflow compilation and execution entry point."""

import logging
from typing import Any, Dict, Optional

from langgraph.graph import END, START, StateGraph

from backend.src.agents import (
    ReportWriter,
    ResearchPlanner,
    ResearchSearcher,
    ResearchSynthesizer,
)
from backend.src.callbacks import ProgressEmitter
from backend.src.config import ResearchConfig, load_default_config
from backend.src.providers import validate_run_config
from backend.src.state import ResearchState
from backend.src.utils.cache import ResearchCache, build_cache_key

logger = logging.getLogger(__name__)


def create_research_graph(
    cfg: Optional[ResearchConfig] = None,
    emitter: Optional[ProgressEmitter] = None,
):
    """Compile an isolated Plan -> Search -> Synthesize -> Write workflow for cfg."""
    active_cfg = cfg or load_default_config()
    active_emitter = emitter or ProgressEmitter()

    planner = ResearchPlanner(cfg=active_cfg, emitter=active_emitter)
    searcher = ResearchSearcher(cfg=active_cfg, emitter=active_emitter)
    synthesizer = ResearchSynthesizer(cfg=active_cfg, emitter=active_emitter)
    writer = ReportWriter(cfg=active_cfg, emitter=active_emitter)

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


def build_run_cache_key(topic: str, cfg: ResearchConfig) -> str:
    """Build cache key including all non-secret configuration parameters."""
    snapshot = cfg.to_public_snapshot()
    snapshot["cache_version"] = 2
    return build_cache_key(topic, snapshot)


async def run_research(
    topic: str,
    cfg: Optional[ResearchConfig] = None,
    emitter: Optional[ProgressEmitter] = None,
    verbose: bool = True,
    use_cache: bool = True,
) -> Dict[str, Any]:
    """Validate configuration and run the complete research workflow."""
    active_cfg = cfg or load_default_config()
    validate_run_config(active_cfg)

    cache = ResearchCache() if use_cache else None
    cache_key = build_run_cache_key(topic, active_cfg) if cache else None
    if cache and cache_key:
        cached = cache.get(cache_key)
        if cached:
            return cached

    graph = create_research_graph(active_cfg, emitter=emitter)
    final_state = await graph.ainvoke(ResearchState(research_topic=topic))
    if cache and cache_key and not final_state.get("error"):
        cache.set(cache_key, final_state)
    if verbose and final_state.get("final_report"):
        logger.info("Report generated: %d characters", len(final_state["final_report"]))
    return final_state
