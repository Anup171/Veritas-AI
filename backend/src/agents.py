"""Agent nodes for the LangGraph deep research workflow."""

import asyncio
import json
import logging
import re
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

from langchain_core.language_models import BaseChatModel
from langchain_core.prompts import ChatPromptTemplate

from backend.src.callbacks import ProgressEmitter
from backend.src.config import ResearchConfig, load_default_config
from backend.src.exceptions import (
    ConfigurationError,
    DeepResearchError,
    PlanningError,
    ProviderError,
    ReportGenerationError,
    SearchError,
    SynthesisError,
)
from backend.src.prompts import (
    PLANNER_SYSTEM_PROMPT,
    PLANNER_USER_TEMPLATE,
    SYNTHESIZER_SYSTEM_PROMPT,
    SYNTHESIZER_USER_TEMPLATE,
    WRITER_BATCH_USER_TEMPLATE,
    WRITER_SYSTEM_PROMPT,
    WRITER_USER_TEMPLATE,
)
from backend.src.providers import build_chat_model
from backend.src.state import ReportSection, ResearchPlan, ResearchState, SearchQuery
from backend.src.utils.citations import CitationFormatter
from backend.src.utils.credibility import CredibilityScorer, is_blocked_nsfw
from backend.src.utils.web_utils import (
    ContentExtractor,
    WebSearchTool,
    create_content_extractor,
    create_search_tool,
)

logger = logging.getLogger(__name__)


def estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4)


def _is_fatal_llm_error(exc: Exception) -> bool:
    if isinstance(exc, (ConfigurationError, ProviderError)):
        return True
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


def _is_rate_limit_error(exc: Exception) -> bool:
    if getattr(exc, "status_code", None) == 429:
        return True
    msg = str(exc).lower()
    return "429" in msg or "rate limit" in msg or "rate_limit" in msg or "too many requests" in msg


def _classify_llm_error(exc: Exception, cfg: ResearchConfig) -> DeepResearchError:
    if isinstance(exc, DeepResearchError):
        return exc
    status = getattr(exc, "status_code", None)
    return ProviderError(
        str(exc),
        provider=cfg.model_provider,
        status_code=status if isinstance(status, int) else None,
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
                    if str(part.get("type", "")).lower() in ("thinking", "reasoning", "reasoning_content"):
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
    """Parse a JSON object from an LLM response without masking reasoning exhaustion."""
    text = _extract_message_text(raw)
    if not text:
        extra = getattr(raw, "additional_kwargs", {}) if raw is not None else {}
        if isinstance(extra, dict) and (extra.get("reasoning_content") or extra.get("reasoning")):
            raise PlanningError(
                "Model used its token budget on reasoning and returned no JSON. "
                "Lower reasoning_effort or increase max_tokens."
            )
        raise PlanningError("Model returned an empty response instead of a JSON plan.")

    candidates: List[str] = [text]
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
    if fenced:
        candidates.append(fenced.group(1).strip())

    first, last = text.find("{"), text.rfind("}")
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

    raise PlanningError(f"Model returned invalid JSON for plan: {text[:180].replace(chr(10), ' ')}")


async def _run_llm_call(
    chain: Any,
    payload: Dict[str, Any],
    *,
    operation: str,
    agent_name: str,
    model_name: str,
    input_text: str,
    cfg: ResearchConfig,
    max_attempts: int,
    on_retry: Optional[Callable[[], Awaitable[None]]] = None,
) -> Tuple[Any, Dict[str, Any]]:
    """Invoke an LLM chain with timeout, bounded retry, and token/timing accounting."""
    timeout_s = max(float(cfg.llm_request_timeout) * 1.5, 90.0)
    input_tokens = estimate_tokens(input_text)

    for attempt in range(max_attempts):
        try:
            started = time.time()
            try:
                raw = await asyncio.wait_for(chain.ainvoke(payload), timeout=timeout_s)
            except asyncio.TimeoutError as exc:
                raise TimeoutError(f"{operation} timed out after {timeout_s:.0f}s") from exc

            duration = round(time.time() - started, 2)
            out_tokens = estimate_tokens(_extract_message_text(raw) or str(raw or ""))
            detail = {
                "agent": agent_name,
                "operation": operation,
                "model": model_name,
                "input_tokens": input_tokens,
                "output_tokens": out_tokens,
                "duration": duration,
                "attempt": attempt + 1,
            }
            return raw, detail
        except Exception as exc:
            classified = _classify_llm_error(exc, cfg)
            logger.warning("%s attempt %d failed: %s", operation, attempt + 1, classified)
            if _is_fatal_llm_error(exc) or attempt == max_attempts - 1:
                raise classified from exc
            if on_retry is not None:
                await on_retry()
            delay = 8.0 if _is_rate_limit_error(exc) else float(2**attempt)
            await asyncio.sleep(delay)

    raise ProviderError(f"{operation} failed after {max_attempts} attempts", provider=cfg.model_provider)


class ResearchPlanner:
    """Plans targeted search queries and report outline."""

    def __init__(
        self,
        cfg: Optional[ResearchConfig] = None,
        llm: Optional[BaseChatModel] = None,
        emitter: Optional[ProgressEmitter] = None,
        max_retries: Optional[int] = None,
    ) -> None:
        self.cfg = cfg or load_default_config()
        self.llm = llm or build_chat_model(self.cfg, default_temperature=0.7)
        self.emitter = emitter or ProgressEmitter()
        self.max_retries = max_retries if max_retries is not None else max(1, self.cfg.llm_max_retries + 1)

    async def plan(self, state: ResearchState) -> Dict[str, Any]:
        await self.emitter.planning_start(state.research_topic)
        prompt = ChatPromptTemplate.from_messages([
            (
                "system",
                PLANNER_SYSTEM_PROMPT.format(
                    max_queries=self.cfg.max_search_queries,
                    max_sections=self.cfg.max_report_sections,
                ),
            ),
            ("human", PLANNER_USER_TEMPLATE),
        ])

        try:
            raw_msg, detail = await _run_llm_call(
                prompt | self.llm,
                {
                    "topic": state.research_topic,
                    "max_queries": self.cfg.max_search_queries,
                    "max_sections": self.cfg.max_report_sections,
                },
                operation="Research planning",
                agent_name="ResearchPlanner",
                model_name=self.cfg.model_name,
                input_text=f"{state.research_topic} {self.cfg.max_search_queries} {self.cfg.max_report_sections}",
                cfg=self.cfg,
                max_attempts=self.max_retries,
            )
            result = _parse_json_object(raw_msg)
            normalized_queries: List[SearchQuery] = []
            for sq in (result.get("search_queries") or [])[: self.cfg.max_search_queries]:
                if isinstance(sq, dict) and sq.get("query"):
                    normalized_queries.append(
                        SearchQuery(
                            query=str(sq["query"]).strip(),
                            purpose=str(sq.get("purpose") or "Targeted web search").strip(),
                        )
                    )
                elif isinstance(sq, str) and sq.strip():
                    normalized_queries.append(SearchQuery(query=sq.strip(), purpose="Targeted web search"))

            if not normalized_queries:
                raise PlanningError("No search queries generated")

            raw_outline = [str(s).strip() for s in (result.get("report_outline") or []) if str(s).strip()]
            if not raw_outline:
                raise PlanningError("Invalid plan structure returned: missing report_outline")

            raw_objectives = [str(o).strip() for o in (result.get("objectives") or []) if str(o).strip()]
            plan = ResearchPlan(
                topic=str(result.get("topic") or state.research_topic).strip(),
                objectives=(raw_objectives or [f"Analyze {state.research_topic}"])[:5],
                search_queries=normalized_queries,
                report_outline=raw_outline[: self.cfg.max_report_sections],
            )
            await self.emitter.planning_complete(len(plan.search_queries), len(plan.report_outline))

            return {
                "plan": plan,
                "current_stage": "searching",
                "iterations": state.iterations + 1,
                "llm_calls": state.llm_calls + 1,
                "total_input_tokens": state.total_input_tokens + detail["input_tokens"],
                "total_output_tokens": state.total_output_tokens + detail["output_tokens"],
                "llm_call_details": state.llm_call_details + [detail],
            }
        except DeepResearchError as exc:
            message = f"Planning failed: {exc}"
            await self.emitter.error(message)
            return {"error": message, "error_code": exc.error_code, "iterations": state.iterations + 1}


class ResearchSearcher:
    """Executes web searches, extracts page text, and enforces credibility thresholds."""

    def __init__(
        self,
        cfg: Optional[ResearchConfig] = None,
        search_tool: Optional[WebSearchTool] = None,
        extractor: Optional[ContentExtractor] = None,
        credibility_scorer: Optional[CredibilityScorer] = None,
        emitter: Optional[ProgressEmitter] = None,
        max_retries: int = 2,
    ) -> None:
        self.cfg = cfg or load_default_config()
        self.search_tool = search_tool or create_search_tool(self.cfg)
        self.extractor = extractor or create_content_extractor()
        self.credibility_scorer = credibility_scorer or CredibilityScorer()
        self.emitter = emitter or ProgressEmitter()
        self.max_retries = max_retries

    async def search(self, state: ResearchState) -> Dict[str, Any]:
        if not state.plan:
            await self.emitter.error("No research plan available")
            return {"error": "No research plan available", "error_code": SearchError.error_code}

        total_queries = len(state.plan.search_queries)
        for i, query in enumerate(state.plan.search_queries, 1):
            await self.emitter.search_start(query.query, i, total_queries)

        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                results_nested = await asyncio.gather(
                    *(self.search_tool.search_async(q.query) for q in state.plan.search_queries),
                    return_exceptions=True,
                )

                search_results = []
                seen_urls = set()
                query_errors: List[Exception] = []
                blocked_count = 0
                for res_list in results_nested:
                    if isinstance(res_list, Exception):
                        query_errors.append(res_list)
                    elif isinstance(res_list, list):
                        for item in res_list:
                            url = getattr(item, "url", None)
                            if not url or url in seen_urls:
                                continue
                            if is_blocked_nsfw(url, getattr(item, "title", ""), getattr(item, "snippet", "")):
                                blocked_count += 1
                                logger.warning("Filtered blocked explicit/NSFW result before extraction: %s", url)
                                continue
                            seen_urls.add(url)
                            search_results.append(item)

                if not search_results and query_errors:
                    first_err = query_errors[0]
                    raise first_err if isinstance(first_err, DeepResearchError) else SearchError(str(first_err))
                if not search_results and blocked_count > 0:
                    raise SearchError(
                        "Search results were excluded because they matched explicit/NSFW content filters. Please refine your topic."
                    )
                if not search_results:
                    raise SearchError("Search did not collect any results")

                max_extract = self.cfg.max_search_results_per_query * len(state.plan.search_queries)
                extracted = await asyncio.gather(
                    *(self.extractor.extract_content_async(r.url) for r in search_results[:max_extract]),
                    return_exceptions=True,
                )
                for res, content in zip(search_results[:max_extract], extracted):
                    if isinstance(content, str) and content:
                        res.content = content

                extracted_count = sum(1 for r in search_results if r.content)
                total_chars = sum(len(r.content) for r in search_results if r.content)
                await self.emitter.extraction_complete(extracted_count, total_chars)

                scored = self.credibility_scorer.score_search_results(search_results)
                filtered = [
                    item
                    for item in scored
                    if item["credibility"]["level"] != "blocked"
                    and item["credibility"]["score"] >= self.cfg.min_credibility_score
                ]
                if not filtered:
                    raise SearchError(
                        f"No search results met the minimum credibility score ({self.cfg.min_credibility_score}/100)."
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
                if isinstance(exc, (ConfigurationError, ProviderError)) or attempt == self.max_retries - 1:
                    code = getattr(exc, "error_code", SearchError.error_code)
                    message = f"Search failed: {exc}"
                    await self.emitter.error(message)
                    return {"error": message, "error_code": code, "iterations": state.iterations + 1}
                await asyncio.sleep(2**attempt)

        return {"error": "Search failed: Maximum retries exceeded", "error_code": SearchError.error_code, "iterations": state.iterations + 1}


class ResearchSynthesizer:
    """Synthesizes collected sources into structured key findings."""

    def __init__(
        self,
        cfg: Optional[ResearchConfig] = None,
        llm: Optional[BaseChatModel] = None,
        emitter: Optional[ProgressEmitter] = None,
        max_retries: Optional[int] = None,
    ) -> None:
        self.cfg = cfg or load_default_config()
        self.llm = llm or build_chat_model(
            self.cfg,
            default_temperature=0.3,
            model_override=self.cfg.summarization_model,
        )
        self.emitter = emitter or ProgressEmitter()
        self.max_retries = max_retries if max_retries is not None else max(1, self.cfg.llm_max_retries + 1)

    async def synthesize(self, state: ResearchState) -> Dict[str, Any]:
        if not state.search_results:
            await self.emitter.error("No search results to synthesize")
            return {"error": "No search results to synthesize", "error_code": SynthesisError.error_code}

        await self.emitter.synthesis_start(len(state.search_results))
        prompt = ChatPromptTemplate.from_messages([
            ("system", SYNTHESIZER_SYSTEM_PROMPT),
            ("human", "{input}"),
        ])
        input_message = SYNTHESIZER_USER_TEMPLATE.format(
            topic=state.research_topic,
            results=self._format_results_text(state.search_results[:20], state.credibility_scores[:20]),
        )

        try:
            raw_msg, detail = await _run_llm_call(
                prompt | self.llm,
                {"input": input_message},
                operation="Research synthesis",
                agent_name="ResearchSynthesizer",
                model_name=self.cfg.summarization_model,
                input_text=input_message,
                cfg=self.cfg,
                max_attempts=self.max_retries,
            )
            key_findings = self._extract_findings(_extract_message_text(raw_msg))
            await self.emitter.synthesis_complete(len(key_findings))

            return {
                "key_findings": key_findings,
                "current_stage": "reporting",
                "iterations": state.iterations + 1,
                "llm_calls": state.llm_calls + 1,
                "total_input_tokens": state.total_input_tokens + detail["input_tokens"],
                "total_output_tokens": state.total_output_tokens + detail["output_tokens"],
                "llm_call_details": state.llm_call_details + [detail],
            }
        except DeepResearchError as exc:
            message = f"Synthesis failed: {exc}"
            await self.emitter.error(message)
            return {"error": message, "error_code": exc.error_code, "iterations": state.iterations + 1}

    def _format_results_text(self, results: list, credibility_scores: list) -> str:
        lines = []
        for i, r in enumerate(results):
            cred_line = ""
            if i < len(credibility_scores):
                cred = credibility_scores[i]
                cred_line = f"\nCredibility: {cred.get('level', 'unknown').upper()} (Score: {cred.get('score', 'N/A')}/100)"
            content_line = f"\nContent: {r.content[:300]}..." if r.content else ""
            lines.append(f"[{i + 1}] {r.title}\nURL: {r.url}{cred_line}\nSnippet: {r.snippet}{content_line}")
        return "\n\n".join(lines)

    def _extract_findings(self, output_text: str) -> List[str]:
        if not output_text.strip():
            raise SynthesisError("Summarization model returned empty synthesis output.")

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

        findings = [
            clean
            for line in output_text.splitlines()
            if len(clean := re.sub(r"^\d+\.\s*", "", line.strip().lstrip("-*>").strip())) > 30
            and not clean.startswith(("[", "]"))
        ]
        if findings:
            return findings[:15]

        raise SynthesisError("Could not parse structured findings from synthesis response.")


class ReportWriter:
    """Writes report sections in batches with per-section fallback."""

    def __init__(
        self,
        cfg: Optional[ResearchConfig] = None,
        llm: Optional[BaseChatModel] = None,
        citation_formatter: Optional[CitationFormatter] = None,
        emitter: Optional[ProgressEmitter] = None,
        max_retries: int = 2,
    ) -> None:
        self.cfg = cfg or load_default_config()
        self.llm = llm or build_chat_model(self.cfg, default_temperature=0.7)
        self.citation_formatter = citation_formatter or CitationFormatter()
        self.emitter = emitter or ProgressEmitter()
        self.max_retries = max_retries

    async def write_report(self, state: ResearchState) -> Dict[str, Any]:
        if not state.plan or not state.key_findings:
            await self.emitter.error("Insufficient data for report generation")
            return {"error": "Insufficient data for report generation", "error_code": ReportGenerationError.error_code}

        outline = state.plan.report_outline
        total_sections = len(outline)
        await self.emitter.writing_start(total_sections)

        report_llm_calls = 0
        report_input_tokens = 0
        report_output_tokens = 0
        report_call_details: List[Dict[str, Any]] = []

        try:
            report_sections: List[ReportSection] = []
            for start_idx in range(1, total_sections + 1, 4):
                batch_titles = outline[start_idx - 1 : start_idx + 3]
                label = (
                    f"Sections {start_idx}-{start_idx + len(batch_titles) - 1}: {batch_titles[0]}"
                    if len(batch_titles) > 1
                    else batch_titles[0]
                )
                await self.emitter.writing_section(label, start_idx, total_sections)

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
                        await self.emitter.writing_section(title, start_idx + offset, total_sections)
                        section, sec_detail = await self._write_section(
                            state.research_topic,
                            title,
                            state.key_findings,
                            state.search_results,
                            start_idx + offset,
                            total_sections,
                        )
                        report_llm_calls += 1
                        report_input_tokens += sec_detail["input_tokens"]
                        report_output_tokens += sec_detail["output_tokens"]
                        report_call_details.append(sec_detail)
                    report_sections.append(section)

            temp_state = ResearchState(
                research_topic=state.research_topic,
                plan=state.plan,
                report_sections=report_sections,
                search_results=state.search_results,
            )
            final_report, had_inline_refs = self._compile_report(temp_state)
            if had_inline_refs and state.search_results:
                final_report = self.citation_formatter.update_report_citations(
                    final_report,
                    style=self.cfg.citation_style,
                    search_results=state.search_results,
                )
            high_count = sum(1 for s in state.credibility_scores if s.get("level") == "high")
            if high_count:
                final_report += f"\n\n---\n\n**Note:** {high_count} high-credibility sources were prioritized in this research."

            if len(final_report) < 500:
                raise ReportGenerationError("Report too short - insufficient content")

            await self.emitter.writing_complete(len(final_report))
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
        except DeepResearchError as exc:
            message = f"Report generation failed: {exc}"
            await self.emitter.error(message)
            return {"error": message, "error_code": exc.error_code, "iterations": state.iterations + 1}

    def _sources_context(self, search_results: List) -> str:
        if not search_results:
            return ""
        return "\nAvailable Sources for Citation:\n" + "\n".join(
            f"[{i + 1}] {r.title} ({r.url})" for i, r in enumerate(search_results[:15])
        )

    def _extract_source_urls(self, content: str, search_results: List) -> List[str]:
        return [
            search_results[int(cite_num) - 1].url
            for cite_num in set(re.findall(r"\[(\d+)\]", content))
            if 0 <= int(cite_num) - 1 < len(search_results)
        ]

    async def _write_sections_batch(
        self,
        topic: str,
        section_titles: List[str],
        findings: List[str],
        search_results: List,
        start_idx: int,
        total_sections: int,
    ) -> Tuple[Dict[str, ReportSection], Optional[Dict[str, Any]]]:
        if len(section_titles) <= 1:
            return {}, None

        prompt = ChatPromptTemplate.from_messages([
            ("system", WRITER_SYSTEM_PROMPT.format(min_words=self.cfg.min_section_words)),
            ("human", "{input}"),
        ])
        input_message = WRITER_BATCH_USER_TEMPLATE.format(
            topic=topic,
            min_words=self.cfg.min_section_words,
            findings="\n".join(f"- {f}" for f in findings),
            sources_context=self._sources_context(search_results),
            sections_list="\n".join(f"- {t}" for t in section_titles),
        )
        label = f"Sections {start_idx}-{start_idx + len(section_titles) - 1}"
        try:
            raw, detail = await _run_llm_call(
                prompt | self.llm,
                {"input": input_message},
                operation=f"Writing {label}",
                agent_name="ReportWriter",
                model_name=self.cfg.model_name,
                input_text=input_message,
                cfg=self.cfg,
                max_attempts=self.max_retries,
                on_retry=lambda: self.emitter.writing_section(f"Retrying {label}", start_idx, total_sections),
            )
            return self._parse_batch_sections(_extract_message_text(raw), section_titles, search_results), detail
        except DeepResearchError as exc:
            if isinstance(exc, ConfigurationError) or (isinstance(exc, ProviderError) and exc.status_code in (400, 401, 402, 403, 404)):
                raise
            logger.warning("Batch write failed (%s); falling back to per-section writes", exc)
            return {}, None

    def _parse_batch_sections(
        self, raw_output: str, section_titles: List[str], search_results: List
    ) -> Dict[str, ReportSection]:
        pattern = re.compile(r"(?:^|\n)[#*\s]*<<<SECTION:\s*(.+?)\s*>>>[*#\s]*")
        matches = list(pattern.finditer(raw_output))
        if not matches:
            return {}

        norm_map = {re.sub(r"\s+", " ", t.strip().lower()): t for t in section_titles}
        parsed: Dict[str, ReportSection] = {}
        for idx, match in enumerate(matches):
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_output)
            body = raw_output[match.end() : end].strip()
            target = norm_map.get(re.sub(r"\s+", " ", match.group(1).strip().lower()))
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
        section_idx: int,
        total_sections: int,
    ) -> Tuple[ReportSection, Dict[str, Any]]:
        prompt = ChatPromptTemplate.from_messages([
            ("system", WRITER_SYSTEM_PROMPT.format(min_words=self.cfg.min_section_words)),
            ("human", "{input}"),
        ])
        input_message = WRITER_USER_TEMPLATE.format(
            topic=topic,
            section_title=section_title,
            min_words=self.cfg.min_section_words,
            findings="\n".join(f"- {f}" for f in findings),
            sources_context=self._sources_context(search_results),
        )
        raw, detail = await _run_llm_call(
            prompt | self.llm,
            {"input": input_message},
            operation=f"Writing section '{section_title}'",
            agent_name="ReportWriter",
            model_name=self.cfg.model_name,
            input_text=input_message,
            cfg=self.cfg,
            max_attempts=self.max_retries,
            on_retry=lambda: self.emitter.writing_section(f"Retrying {section_title}", section_idx, total_sections),
        )
        content = _extract_message_text(raw)
        if len(content.strip()) < 50:
            raise ReportGenerationError(f"Generated content for section '{section_title}' was empty or too short.")
        return (
            ReportSection(
                title=section_title,
                content=content,
                sources=self._extract_source_urls(content, search_results),
            ),
            detail,
        )

    def _compile_report(self, state: ResearchState) -> Tuple[str, bool]:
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
                }[self.cfg.citation_style.lower()]
                parts.extend(f"{i}. {fmt(url, title)}\n" for i, (url, title) in enumerate(source_info[:30], 1))
            else:
                parts.append("*No sources were available for this research.*\n")

        return "".join(parts), has_refs
