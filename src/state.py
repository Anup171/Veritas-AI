"""State models for the Deep Research LangGraph workflow."""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class SearchQuery(BaseModel):
    """A search query with metadata."""

    query: str = Field(description="The search query text")
    purpose: str = Field(description="Why this query is being made")
    completed: bool = Field(default=False)


class SearchResult(BaseModel):
    """A search result with extracted page content."""

    query: str = Field(description="The original query")
    title: str = Field(description="Result title")
    url: str = Field(description="Result URL")
    snippet: str = Field(description="Result snippet/summary")
    content: Optional[str] = Field(default=None, description="Full extracted text if available")


class ReportSection(BaseModel):
    """A written section of the research report."""

    title: str = Field(description="Section title")
    content: str = Field(description="Section content in markdown")
    sources: List[str] = Field(default_factory=list, description="Source URLs cited")


class ResearchPlan(BaseModel):
    """Structured research plan with queries and section outline."""

    topic: str = Field(description="The research topic")
    objectives: List[str] = Field(description="Research objectives")
    search_queries: List[SearchQuery] = Field(description="Search queries to execute")
    report_outline: List[str] = Field(description="Outline of report sections")


class ResearchState(BaseModel):
    """Mutable workflow state passed between LangGraph nodes."""

    research_topic: str = Field(description="The topic to research")
    plan: Optional[ResearchPlan] = Field(default=None)
    search_results: List[SearchResult] = Field(default_factory=list)
    key_findings: List[str] = Field(default_factory=list)
    report_sections: List[ReportSection] = Field(default_factory=list)
    final_report: Optional[str] = Field(default=None)

    current_stage: Literal[
        "planning", "searching", "synthesizing", "reporting", "complete"
    ] = "planning"
    error: Optional[str] = Field(default=None)
    error_code: Optional[str] = Field(default=None)
    iterations: int = Field(default=0)

    credibility_scores: List[Dict[str, Any]] = Field(default_factory=list)
    llm_calls: int = Field(default=0)
    total_input_tokens: int = Field(default=0)
    total_output_tokens: int = Field(default=0)
    llm_call_details: List[Dict[str, Any]] = Field(default_factory=list)
