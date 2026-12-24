"""Agent nodes for the LangGraph research workflow."""

import asyncio
import json
import logging
import re
import time
from typing import Any, Dict, List, Optional

from langchain_core.language_models import BaseChatModel
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from src.callbacks import (
    emit_error,
    emit_extraction_complete,
    emit_planning_complete,
    emit_planning_start,
    emit_search_start,
    emit_synthesis_complete,
    emit_synthesis_start,
    emit_writing_complete,
    emit_writing_section,
    emit_writing_start,
)
from src.config import config
from src.exceptions import PlanningError, ReportGenerationError, SearchError
from src.prompts import (
    PLANNER_SYSTEM_PROMPT,
    PLANNER_USER_TEMPLATE,
    SYNTHESIZER_SYSTEM_PROMPT,
    SYNTHESIZER_USER_TEMPLATE,
    WRITER_BATCH_USER_TEMPLATE,
    WRITER_SYSTEM_PROMPT,
    WRITER_USER_TEMPLATE,
)
from src.state import ReportSection, ResearchPlan, ResearchState, SearchQuery
from src.utils.citations import CitationFormatter
from src.utils.credibility import CredibilityScorer
from src.utils.web_utils import get_content_extractor, get_search_tool

logger = logging.getLogger(__name__)


def estimate_tokens(text: str) -> int:
    """Rough token estimate (~4 characters per token)."""
    return max(1, len(text) // 4)


def _get_llm_call_timeout(provider: Optional[str] = None) -> float:
    base = max(float(config.llm_request_timeout), 10.0)
    return max(base * 1.5, 90.0)


def _is_fatal_llm_error(exc: Exception) -> bool:
    if getattr(exc, "status_code", None) in (400, 401, 402, 403, 404):
        return True
    msg = str(exc).lower()
    return any(
        token in msg
        for token in (
            "invalid api key",
            "invalid_api_key",
            "incorrect api key",
            "api key not valid",
            "api_key_invalid",
            "invalid x-api-key",
            "authentication",
            "unauthorized",
            "permission denied",
            "insufficient_quota",
            "billing",
            "model_not_found",
            "does not exist",
            "not found for api version",
            "unsupported parameter",
            "unsupported value",
        )
    )


def _extract_message_text(raw: Any) -> str:
    """Extract clean assistant text from LangChain AIMessage/str and strip <think> tags."""
    if raw is None:
        return ""
    if isinstance(raw, str):
        text = raw
    elif hasattr(raw, "content"):
        content = getattr(raw, "content")
        if isinstance(content, str):
            text = content
        elif isinstance(content, list):
            chunks: List[str] = []
            for part in content:
                if isinstance(part, str):
                    chunks.append(part)
                elif isinstance(part, dict):
                    part_type = str(part.get("type", "")).lower()
                    if part_type in ("thinking", "reasoning", "reasoning_content"):
                        continue
                    if isinstance(part.get("text"), str):
                        chunks.append(part["text"])
            text = "\n".join(chunks)
        else:
            text = getattr(raw, "text", None) or str(content or "")
    else:
        text = str(raw)

    return re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()


def _parse_json_object(raw: Any) -> Dict[str, Any]:
    """Resiliently parse a JSON object from an LLM response."""
    text = _extract_message_text(raw)
    if not text:
        extra = getattr(raw, "additional_kwargs", {}) if raw is not None else {}
        if isinstance(extra, dict) and (extra.get("reasoning_content") or extra.get("reasoning")):
            raise PlanningError(
                "Model used its token budget on reasoning and returned no JSON. Try Low effort or another model."
            )
        raise PlanningError("Model returned an empty response instead of a JSON plan.")

    candidates: List[str] = [text]
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
    if fenced:
        candidates.append(fenced.group(1).strip())

    first = text.find("{")
    last = text.rfind("}")
    if first != -1 and last > first:
        candidates.append(text[first : last + 1].strip())

    for cand in candidates:
        for attempt_text in (cand, re.sub(r",\s*([}\]])", r"\1", cand)):
            try:
                parsed = json.loads(attempt_text)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                continue

    preview = text[:180].replace("\n", " ")
    raise PlanningError(f"Model returned invalid JSON for plan: {preview}")


def _is_rate_limit_error(exc: Exception) -> bool:
    if getattr(exc, "status_code", None) == 429:
        return True
    msg = str(exc).lower()
    return "429" in msg or "rate limit" in msg or "rate_limit" in msg or "too many requests" in msg


async def _invoke_chain_with_timeout(
    chain: Any,
    payload: Dict[str, Any],
    operation: str,
    provider: Optional[str] = None,
) -> Any:
    timeout_s = _get_llm_call_timeout(provider)
    try:
        return await asyncio.wait_for(chain.ainvoke(payload), timeout=timeout_s)
    except asyncio.TimeoutError as exc:
        raise TimeoutError(f"{operation} timed out after {timeout_s:.0f}s") from exc


def get_llm(
    temperature: float = 0.7,
    model_override: Optional[str] = None,
    provider_override: Optional[str] = None,
) -> BaseChatModel:
    """Create a chat model instance with explicit timeouts, token budgets, and retry bounds."""
    model_name = model_override or config.model_name
    provider = provider_override or config.model_provider
    request_timeout = max(float(config.llm_request_timeout), 10.0)
    max_retries = max(int(config.llm_max_retries), 0)
    effort = config.reasoning_effort if config.reasoning_effort in ("low", "medium", "high", "xhigh") else "low"

    if provider == "anthropic":
        return ChatOpenAI(
            model=model_name,
            base_url="https://api.anthropic.com/v1/",
            api_key=config.anthropic_api_key,
            temperature=temperature,
            max_tokens=8192,
            timeout=request_timeout,
            max_retries=max_retries,
        )
    if provider == "openai":
        is_reasoning = model_name.lower().startswith(("gpt-5", "gpt-6", "o1", "o3", "o4"))
        openai_kwargs: Dict[str, Any] = {
            "model": model_name,
            "base_url": f"{config.openai_base_url.rstrip('/')}/v1",
            "api_key": config.openai_api_key,
            "max_tokens": 8192,
            "timeout": request_timeout,
            "max_retries": max_retries,
        }
        if is_reasoning:
            openai_kwargs["reasoning_effort"] = effort
        else:
            openai_kwargs["temperature"] = temperature
        return ChatOpenAI(**openai_kwargs)
    if provider == "groq":
        groq_kwargs: Dict[str, Any] = {
            "model": model_name,
            "groq_api_key": config.groq_api_key,
            "temperature": temperature,
            "max_tokens": 8192,
            "timeout": request_timeout,
            "max_retries": max_retries,
        }
        lower_model = model_name.lower()
        if "gpt-oss" in lower_model or "qwen" in lower_model:
            groq_kwargs["reasoning_effort"] = "high" if effort == "xhigh" else effort
        return ChatGroq(**groq_kwargs)

    gemini_kwargs: Dict[str, Any] = {
        "model": model_name,
        "google_api_key": config.google_api_key,
        "max_output_tokens": 8192,
        "timeout": request_timeout,
        "max_retries": max_retries,
    }
    if "gemini-3" in model_name.lower():
        gemini_kwargs["reasoning_effort"] = effort
    else:
        gemini_kwargs["temperature"] = temperature
    return ChatGoogleGenerativeAI(**gemini_kwargs)


class ResearchPlanner:
    """Plans targeted search queries and report outline."""

    def __init__(self, llm: Optional[BaseChatModel] = None, max_retries: int = 3):
        self.llm = llm or get_llm(temperature=0.7)
        self.max_retries = max_retries

    async def plan(self, state: ResearchState) -> Dict[str, Any]:
        await emit_planning_start(state.research_topic)
        prompt = ChatPromptTemplate.from_messages([
            (
                "system",
                PLANNER_SYSTEM_PROMPT.format(
                    max_queries=config.max_search_queries,
                    max_sections=config.max_report_sections,
                ),
            ),
            ("human", PLANNER_USER_TEMPLATE),
        ])

        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                chain = prompt | self.llm
                input_tokens = estimate_tokens(
                    f"{state.research_topic} {config.max_search_queries} {config.max_report_sections}"
                )
                raw_msg = await _invoke_chain_with_timeout(
                    chain,
                    {
                        "topic": state.research_topic,
                        "max_queries": config.max_search_queries,
                        "max_sections": config.max_report_sections,
                    },
                    operation="Research planning",
                )
                result = _parse_json_object(raw_msg)
                duration = time.time() - start_time
                output_tokens = estimate_tokens(str(result))

                raw_queries = result.get("search_queries") or []
                normalized_queries: List[SearchQuery] = []
                for sq in raw_queries[: config.max_search_queries]:
                    if isinstance(sq, dict) and sq.get("query"):
                        normalized_queries.append(
                            SearchQuery(
                                query=str(sq["query"]).strip(),
                                purpose=str(sq.get("purpose") or "Targeted web search").strip(),
                            )
                        )
                    elif isinstance(sq, str) and sq.strip():
                        normalized_queries.append(
                            SearchQuery(query=sq.strip(), purpose="Targeted web search")
                        )

                if not normalized_queries:
                    raise PlanningError("No search queries generated")

                raw_objectives = [str(o).strip() for o in (result.get("objectives") or []) if str(o).strip()]
                raw_outline = [str(s).strip() for s in (result.get("report_outline") or []) if str(s).strip()]
                if not raw_outline:
                    raise PlanningError("Invalid plan structure returned: missing report_outline")

                plan = ResearchPlan(
                    topic=str(result.get("topic") or state.research_topic).strip(),
                    objectives=(raw_objectives or [f"Analyze {state.research_topic}"])[:5],
                    search_queries=normalized_queries,
                    report_outline=raw_outline[: config.max_report_sections],
                )
                await emit_planning_complete(len(plan.search_queries), len(plan.report_outline))

                return {
                    "plan": plan,
                    "current_stage": "searching",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + 1,
                    "total_input_tokens": state.total_input_tokens + input_tokens,
                    "total_output_tokens": state.total_output_tokens + output_tokens,
                    "llm_call_details": state.llm_call_details
                    + [{
                        "agent": "ResearchPlanner",
                        "operation": "plan",
                        "model": config.model_name,
                        "input_tokens": input_tokens,
                        "output_tokens": output_tokens,
                        "duration": round(duration, 2),
                        "attempt": attempt + 1,
                    }],
                }
            except Exception as exc:
                logger.warning("Planning attempt %d failed: %s", attempt + 1, exc)
                if _is_fatal_llm_error(exc) or attempt == self.max_retries - 1:
                    await emit_error(f"Planning failed: {exc}")
                    return {"error": f"Planning failed: {exc}", "iterations": state.iterations + 1}
                await asyncio.sleep(2**attempt)

        return {"error": "Planning failed: Maximum retries exceeded", "iterations": state.iterations + 1}


class ResearchSearcher:
    """Executes parallel web searches, extracts page text, and scores credibility."""

    def __init__(
        self,
        credibility_scorer: Optional[CredibilityScorer] = None,
        max_retries: int = 3,
    ):
        self.credibility_scorer = credibility_scorer or CredibilityScorer()
        self.max_retries = max_retries

    async def search(self, state: ResearchState) -> Dict[str, Any]:
        if not state.plan:
            await emit_error("No research plan available")
            return {"error": "No research plan available"}

        total_queries = len(state.plan.search_queries)
        for i, query in enumerate(state.plan.search_queries, 1):
            await emit_search_start(query.query, i, total_queries)

        search_tool = get_search_tool()
        extractor = get_content_extractor()

        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                results_nested = await asyncio.gather(
                    *(search_tool.search_async(q.query) for q in state.plan.search_queries),
                    return_exceptions=True,
                )

                search_results = []
                seen_urls = set()
                for res_list in results_nested:
                    if isinstance(res_list, list):
                        for item in res_list:
                            if getattr(item, "url", None) and item.url not in seen_urls:
                                seen_urls.add(item.url)
                                search_results.append(item)

                max_extract = config.max_search_results_per_query * len(state.plan.search_queries)
                extracted = await asyncio.gather(
                    *(extractor.extract_content_async(r.url) for r in search_results[:max_extract]),
                    return_exceptions=True,
                )
                for res, content in zip(search_results[:max_extract], extracted):
                    if isinstance(content, str) and content:
                        res.content = content

                extracted_count = sum(1 for r in search_results if r.content)
                total_chars = sum(len(r.content) for r in search_results if r.content)
                await emit_extraction_complete(extracted_count, total_chars)

                if not search_results:
                    raise SearchError("Search did not collect any results")

                scored = self.credibility_scorer.score_search_results(search_results)
                filtered = [
                    item for item in scored if item["credibility"]["score"] >= config.min_credibility_score
                ]
                if len(filtered) < 2 and len(scored) >= 2:
                    filtered = scored[: min(len(scored), 3)]
                elif not filtered:
                    raise SearchError(
                        f"No search results met the minimum credibility score ({config.min_credibility_score})."
                    )

                for q in state.plan.search_queries:
                    q.completed = True

                return {
                    "search_results": [item["result"] for item in filtered],
                    "credibility_scores": [item["credibility"] for item in filtered],
                    "current_stage": "synthesizing",
                    "iterations": state.iterations + 1,
                    "llm_call_details": state.llm_call_details
                    + [{
                        "agent": "ResearchSearcher",
                        "operation": "search",
                        "duration": round(time.time() - start_time, 2),
                        "results_count": len(filtered),
                    }],
                }
            except Exception as exc:
                logger.warning("Search attempt %d failed: %s", attempt + 1, exc)
                if attempt == self.max_retries - 1:
                    await emit_error(f"Search failed: {exc}")
                    return {"error": f"Search failed: {exc}", "iterations": state.iterations + 1}
                await asyncio.sleep(2**attempt)

        return {"error": "Search failed: Maximum retries exceeded", "iterations": state.iterations + 1}


class ResearchSynthesizer:
    """Synthesizes collected sources into structured key findings."""

    def __init__(self, llm: Optional[BaseChatModel] = None, max_retries: int = 3):
        self.llm = llm or get_llm(temperature=0.3, model_override=config.summarization_model)
        self.max_retries = max_retries

    async def synthesize(self, state: ResearchState) -> Dict[str, Any]:
        if not state.search_results:
            await emit_error("No search results to synthesize")
            return {"error": "No search results to synthesize"}

        await emit_synthesis_start(len(state.search_results))

        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                limit = max(5, 20 - attempt * 5)
                results_slice = state.search_results[:limit]
                cred_slice = state.credibility_scores[:limit] if state.credibility_scores else []

                input_message = SYNTHESIZER_USER_TEMPLATE.format(
                    topic=state.research_topic,
                    results=self._format_results_text(results_slice, cred_slice),
                )
                input_tokens = estimate_tokens(input_message)
                prompt = ChatPromptTemplate.from_messages([
                    ("system", SYNTHESIZER_SYSTEM_PROMPT),
                    ("human", "{input}"),
                ])
                chain = prompt | self.llm
                raw_msg = await _invoke_chain_with_timeout(
                    chain, {"input": input_message}, operation="Research synthesis"
                )
                output_text = _extract_message_text(raw_msg)

                duration = time.time() - start_time
                output_tokens = estimate_tokens(output_text)
                key_findings = self._extract_findings(output_text, state.search_results)
                await emit_synthesis_complete(len(key_findings))

                return {
                    "key_findings": key_findings,
                    "current_stage": "reporting",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + 1,
                    "total_input_tokens": state.total_input_tokens + input_tokens,
                    "total_output_tokens": state.total_output_tokens + output_tokens,
                    "llm_call_details": state.llm_call_details
                    + [{
                        "agent": "ResearchSynthesizer",
                        "operation": "synthesis",
                        "model": config.summarization_model,
                        "input_tokens": input_tokens,
                        "output_tokens": output_tokens,
                        "duration": round(duration, 2),
                        "attempt": attempt + 1,
                    }],
                }
            except Exception as exc:
                logger.warning("Synthesis attempt %d failed: %s", attempt + 1, exc)
                if _is_fatal_llm_error(exc) or attempt == self.max_retries - 1:
                    await emit_error(f"Synthesis failed: {exc}")
                    return {"error": f"Synthesis failed: {exc}", "iterations": state.iterations + 1}
                await asyncio.sleep(2**attempt)

        return {"error": "Synthesis failed: Maximum retries exceeded", "iterations": state.iterations + 1}

    def _format_results_text(self, results: list, credibility_scores: list) -> str:
        lines = []
        for i, r in enumerate(results):
            cred_line = ""
            if i < len(credibility_scores):
                cred = credibility_scores[i]
                cred_line = (
                    f"\nCredibility: {cred.get('level', 'unknown').upper()} "
                    f"(Score: {cred.get('score', 'N/A')}/100)"
                )
            content_line = f"\nContent: {r.content[:300]}..." if r.content else ""
            lines.append(f"[{i + 1}] {r.title}\nURL: {r.url}{cred_line}\nSnippet: {r.snippet}{content_line}")
        return "\n\n".join(lines)

    def _extract_findings(self, output_text: str, search_results: list) -> List[str]:
        candidates = []
        fenced = re.search(r"```(?:json)?\s*(\[[\s\S]*?\])\s*```", output_text, re.IGNORECASE)
        if fenced:
            candidates.append(fenced.group(1))
        first, last = output_text.find("["), output_text.rfind("]")
        if first != -1 and last > first:
            candidates.append(output_text[first : last + 1])

        for candidate in candidates:
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, list):
                    items = [str(f).strip() for f in parsed if len(str(f).strip()) > 15]
                    if items:
                        return items[:15]
            except json.JSONDecodeError:
                continue

        findings = []
        for line in output_text.splitlines():
            clean = re.sub(r"^\d+\.\s*", "", line.strip().lstrip("-*>").strip())
            if len(clean) > 30 and not clean.startswith(("[", "]")):
                findings.append(clean)
        if findings:
            return findings[:15]

        return [f"{r.title}: {r.snippet[:100]}..." for r in search_results[:10] if r.snippet]


class ReportWriter:
    """Writes report sections in batches with per-section fallback."""

    def __init__(
        self,
        llm: Optional[BaseChatModel] = None,
        citation_formatter: Optional[CitationFormatter] = None,
        citation_style: str = "apa",
        max_retries: int = 2,
    ):
        self.llm = llm or get_llm(temperature=0.7)
        self.citation_formatter = citation_formatter or CitationFormatter()
        self.citation_style = citation_style
        self.max_retries = max_retries

    async def write_report(self, state: ResearchState) -> Dict[str, Any]:
        if not state.plan or not state.key_findings:
            await emit_error("Insufficient data for report generation")
            return {"error": "Insufficient data for report generation"}

        outline = state.plan.report_outline
        total_sections = len(outline)
        await emit_writing_start(total_sections)

        report_llm_calls = 0
        report_input_tokens = 0
        report_output_tokens = 0
        report_call_details: List[Dict[str, Any]] = []

        for attempt in range(self.max_retries):
            try:
                report_sections: List[ReportSection] = []
                batch_size = 4
                for start_idx in range(1, total_sections + 1, batch_size):
                    batch_titles = outline[start_idx - 1 : start_idx - 1 + batch_size]
                    label = (
                        f"Sections {start_idx}-{start_idx + len(batch_titles) - 1}: {batch_titles[0]}"
                        if len(batch_titles) > 1
                        else batch_titles[0]
                    )
                    await emit_writing_section(label, start_idx, total_sections)

                    batch_map, batch_detail = await self._write_sections_batch(
                        state.research_topic,
                        batch_titles,
                        state.key_findings,
                        state.search_results,
                        start_idx,
                        total_sections,
                    )
                    if batch_detail:
                        report_llm_calls += 1
                        report_input_tokens += batch_detail["input_tokens"]
                        report_output_tokens += batch_detail["output_tokens"]
                        report_call_details.append(batch_detail)

                    for offset, title in enumerate(batch_titles):
                        section = batch_map.get(title)
                        if section is None:
                            await emit_writing_section(title, start_idx + offset, total_sections)
                            section, sec_detail = await self._write_section(
                                state.research_topic,
                                title,
                                state.key_findings,
                                state.search_results,
                                start_idx + offset,
                                total_sections,
                            )
                            if sec_detail:
                                report_llm_calls += 1
                                report_input_tokens += sec_detail["input_tokens"]
                                report_output_tokens += sec_detail["output_tokens"]
                                report_call_details.append(sec_detail)
                        if section:
                            report_sections.append(section)

                if not report_sections:
                    raise ReportGenerationError("No report sections generated")

                temp_state = ResearchState(
                    research_topic=state.research_topic,
                    plan=state.plan,
                    report_sections=report_sections,
                    search_results=state.search_results,
                )
                final_report = self._compile_report(temp_state)
                if state.search_results:
                    final_report = self.citation_formatter.update_report_citations(
                        final_report, style=self.citation_style, search_results=state.search_results
                    )
                if state.credibility_scores:
                    high_count = sum(1 for s in state.credibility_scores if s.get("level") == "high")
                    if high_count:
                        final_report += (
                            f"\n\n---\n\n**Note:** {high_count} high-credibility sources "
                            "were prioritized in this research."
                        )
                if len(final_report) < 500:
                    raise ReportGenerationError("Report too short - insufficient content")

                await emit_writing_complete(len(final_report))
                return {
                    "report_sections": report_sections,
                    "final_report": final_report,
                    "current_stage": "complete",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + report_llm_calls,
                    "total_input_tokens": state.total_input_tokens + report_input_tokens,
                    "total_output_tokens": state.total_output_tokens + report_output_tokens,
                    "llm_call_details": state.llm_call_details + report_call_details,
                }
            except Exception as exc:
                logger.warning("Report attempt %d failed: %s", attempt + 1, exc)
                if _is_fatal_llm_error(exc) or attempt == self.max_retries - 1:
                    await emit_error(f"Report generation failed: {exc}")
                    return {"error": f"Report writing failed: {exc}", "iterations": state.iterations + 1}
                await asyncio.sleep(2**attempt)

        return {"error": "Report generation failed: Maximum retries exceeded", "iterations": state.iterations + 1}

    def _sources_context(self, search_results: List) -> str:
        if not search_results:
            return ""
        return "\nAvailable Sources for Citation:\n" + "\n".join(
            f"[{i + 1}] {r.title} ({r.url})" for i, r in enumerate(search_results[:15])
        )

    def _extract_source_urls(self, content: str, search_results: List) -> List[str]:
        urls = []
        for cite_num in set(re.findall(r"\[(\d+)\]", content)):
            idx = int(cite_num) - 1
            if 0 <= idx < len(search_results):
                urls.append(search_results[idx].url)
        return urls

    async def _write_sections_batch(
        self,
        topic: str,
        section_titles: List[str],
        findings: List[str],
        search_results: List,
        start_idx: int,
        total_sections: int,
    ) -> tuple[Dict[str, Optional[ReportSection]], Optional[Dict[str, Any]]]:
        if len(section_titles) <= 1:
            return {}, None

        prompt = ChatPromptTemplate.from_messages([
            ("system", WRITER_SYSTEM_PROMPT.format(min_words=config.min_section_words)),
            ("human", "{input}"),
        ])
        input_message = WRITER_BATCH_USER_TEMPLATE.format(
            topic=topic,
            min_words=config.min_section_words,
            findings="\n".join(f"- {f}" for f in findings),
            sources_context=self._sources_context(search_results),
            sections_list="\n".join(f"- {t}" for t in section_titles),
        )
        input_tokens = estimate_tokens(input_message)
        chain = prompt | self.llm

        for attempt in range(2):
            try:
                start_time = time.time()
                raw = await _invoke_chain_with_timeout(
                    chain,
                    {"input": input_message},
                    operation=f"Writing sections {start_idx}-{start_idx + len(section_titles) - 1}",
                )
                raw_text = _extract_message_text(raw)
                detail = {
                    "agent": "ReportWriter",
                    "operation": f"write_batch_{start_idx}_{start_idx + len(section_titles) - 1}",
                    "model": config.model_name,
                    "input_tokens": input_tokens,
                    "output_tokens": estimate_tokens(raw_text),
                    "duration": round(time.time() - start_time, 2),
                }
                return self._parse_batch_sections(raw_text, section_titles, search_results), detail
            except Exception as exc:
                if _is_fatal_llm_error(exc):
                    raise
                if attempt == 1:
                    logger.warning("Batch write failed (%s); falling back to per-section writes", exc)
                    return {}, None
                delay = 8.0 if _is_rate_limit_error(exc) else 2.0
                await emit_writing_section(
                    f"Retrying sections {start_idx}-{start_idx + len(section_titles) - 1}",
                    start_idx,
                    total_sections,
                )
                await asyncio.sleep(delay)

        return {}, None

    def _parse_batch_sections(
        self, raw_output: str, section_titles: List[str], search_results: List
    ) -> Dict[str, Optional[ReportSection]]:
        pattern = re.compile(r"(?:^|\n)[#*\s]*<<<SECTION:\s*(.+?)\s*>>>[*#\s]*")
        matches = list(pattern.finditer(raw_output))
        if not matches:
            return {}

        norm_map = {t.strip().lower(): t for t in section_titles}
        parsed: Dict[str, Optional[ReportSection]] = {}
        for idx, match in enumerate(matches):
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_output)
            body = raw_output[match.end() : end].strip()
            target = norm_map.get(match.group(1).strip().lower())
            if target is None and idx < len(section_titles) and section_titles[idx] not in parsed:
                target = section_titles[idx]
            if target and len(body) >= 50:
                parsed[target] = ReportSection(
                    title=target,
                    content=body,
                    sources=self._extract_source_urls(body, search_results),
                )
        return parsed

    async def _write_section(
        self,
        topic: str,
        section_title: str,
        findings: List[str],
        search_results: List,
        section_idx: Optional[int] = None,
        total_sections: Optional[int] = None,
    ) -> tuple[Optional[ReportSection], Optional[Dict[str, Any]]]:
        prompt = ChatPromptTemplate.from_messages([
            ("system", WRITER_SYSTEM_PROMPT.format(min_words=config.min_section_words)),
            ("human", "{input}"),
        ])
        input_message = WRITER_USER_TEMPLATE.format(
            topic=topic,
            section_title=section_title,
            min_words=config.min_section_words,
            findings="\n".join(f"- {f}" for f in findings),
            sources_context=self._sources_context(search_results),
        )
        input_tokens = estimate_tokens(input_message)
        chain = prompt | self.llm

        for attempt in range(2):
            try:
                start_time = time.time()
                raw = await _invoke_chain_with_timeout(
                    chain, {"input": input_message}, operation=f"Writing section '{section_title}'"
                )
                content = _extract_message_text(raw)
                detail = {
                    "agent": "ReportWriter",
                    "operation": f"write_section_{section_title[:30]}",
                    "model": config.model_name,
                    "input_tokens": input_tokens,
                    "output_tokens": estimate_tokens(content),
                    "duration": round(time.time() - start_time, 2),
                }
                if len(content.strip()) < 50:
                    if not findings:
                        return None, None
                    content = "\n\n" + "\n".join(findings[:3]) + "\n\n"

                return (
                    ReportSection(
                        title=section_title,
                        content=content,
                        sources=self._extract_source_urls(content, search_results),
                    ),
                    detail,
                )
            except Exception as exc:
                if _is_fatal_llm_error(exc):
                    raise
                if attempt == 1:
                    logger.error("Error writing section '%s': %s", section_title, exc)
                    return None, None
                delay = 8.0 if _is_rate_limit_error(exc) else 2.0
                if section_idx is not None and total_sections is not None:
                    await emit_writing_section(f"Retrying {section_title}", section_idx, total_sections)
                await asyncio.sleep(delay)

        return None, None

    def _compile_report(self, state: ResearchState) -> str:
        search_results = state.search_results or []
        report_sections = state.report_sections or []

        unique_urls = {r.url for r in search_results if getattr(r, "url", None)}
        for sec in report_sections:
            unique_urls.update(sec.sources)
        source_count = len(unique_urls) or len(search_results)

        parts = [
            f"# {state.research_topic}\n",
            "**Deep Research Report**\n",
            "\n## Executive Summary\n",
            f"This report provides a comprehensive analysis of {state.research_topic}. ",
            f"The research was conducted across **{source_count} sources** ",
            f"and synthesized into **{len(report_sections)} key sections**.\n",
            "\n## Research Objectives\n",
        ]
        if state.plan:
            parts.extend(f"{i}. {obj}\n" for i, obj in enumerate(state.plan.objectives, 1))
        parts.append("\n---\n")

        has_refs = False
        for sec in report_sections:
            content = sec.content.strip()
            if "## References" in content or sec.title.lower() == "references":
                has_refs = True
            if content.startswith(f"## {sec.title}"):
                parts.append(f"\n{content}\n\n")
            else:
                parts.extend([f"\n## {sec.title}\n\n", content, "\n"])

        if not has_refs:
            parts.append("\n---\n\n## References\n\n")
            source_info = []
            seen = set()
            for r in search_results:
                if getattr(r, "url", None) and r.url not in seen:
                    seen.add(r.url)
                    source_info.append((r.url, getattr(r, "title", "")))
            for sec in report_sections:
                for url in sec.sources:
                    if url not in seen:
                        seen.add(url)
                        source_info.append((url, ""))
            if source_info:
                fmt = {
                    "apa": self.citation_formatter.format_apa,
                    "mla": self.citation_formatter.format_mla,
                    "chicago": self.citation_formatter.format_chicago,
                    "ieee": self.citation_formatter.format_ieee,
                }.get(self.citation_style.lower(), self.citation_formatter.format_apa)
                parts.extend(f"{i}. {fmt(url, title)}\n" for i, (url, title) in enumerate(source_info[:30], 1))
            else:
                parts.append("*No sources were available for this research.*\n")

        return "".join(parts)
