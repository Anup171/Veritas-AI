"""Agent nodes for the research workflow with dependency injection."""

import asyncio
from typing import List, Optional, Dict, Any, Protocol
import logging
import time
import json
import re

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_ollama import ChatOllama
from langchain_openai import ChatOpenAI
from langchain_groq import ChatGroq
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser, JsonOutputParser
from langchain_core.language_models import BaseChatModel

from src.state import ResearchState, ResearchPlan, SearchQuery, ReportSection, SearchResult
from src.utils.tools import get_research_tools
from src.config import config
from src.utils.credibility import CredibilityScorer
from src.utils.citations import CitationFormatter
from src.llm_tracker import estimate_tokens
from src.exceptions import PlanningError, SearchError, SynthesisError, ReportGenerationError
from src.prompts import (
    PLANNER_SYSTEM_PROMPT, PLANNER_USER_TEMPLATE,
    SEARCHER_SYSTEM_PROMPT, SEARCHER_USER_TEMPLATE,
    SYNTHESIZER_SYSTEM_PROMPT, SYNTHESIZER_USER_TEMPLATE,
    WRITER_SYSTEM_PROMPT, WRITER_USER_TEMPLATE
)
from src.prompts.writer import WRITER_BATCH_USER_TEMPLATE
from src.callbacks import (
    emit_planning_start, emit_planning_complete,
    emit_search_start, emit_search_results, 
    emit_extraction_start, emit_extraction_complete,
    emit_synthesis_start, emit_synthesis_progress, emit_synthesis_complete,
    emit_writing_start, emit_writing_section, emit_writing_complete,
    emit_error
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# =============================================================================
# LLM Factory
# =============================================================================

def _get_llm_call_timeout(provider: Optional[str] = None) -> float:
    """Return an explicit asyncio wall-clock timeout for a single LLM invocation."""
    active_provider = provider or config.model_provider
    base = max(float(config.llm_request_timeout), 10.0)
    if active_provider in ("ollama", "llamacpp"):
        return max(base * 1.5, 180.0)
    return max(base * 1.5, 90.0)


def _is_fatal_llm_error(exc: Exception) -> bool:
    """Return True for non-retryable auth/config/model errors."""
    status_code = getattr(exc, "status_code", None)
    if status_code in (401, 403, 404):
        return True
    msg = str(exc).lower()
    return any(
        token in msg
        for token in (
            "invalid api key",
            "invalid_api_key",
            "incorrect api key",
            "authentication",
            "unauthorized",
            "permission denied",
            "model_not_found",
            "does not exist",
            "not found for api version",
        )
    )


def _is_rate_limit_error(exc: Exception) -> bool:
    """Return True if the exception looks like an upstream 429 rate-limit error."""
    status_code = getattr(exc, "status_code", None)
    if status_code == 429:
        return True
    msg = str(exc).lower()
    return "429" in msg or "rate limit" in msg or "rate_limit" in msg or "too many requests" in msg


async def _invoke_chain_with_timeout(
    chain: Any,
    payload: Dict[str, Any],
    operation: str,
    provider: Optional[str] = None,
) -> Any:
    """Invoke a LangChain runnable with a hard asyncio timeout guard."""
    timeout_s = _get_llm_call_timeout(provider)
    try:
        return await asyncio.wait_for(chain.ainvoke(payload), timeout=timeout_s)
    except asyncio.TimeoutError as exc:
        raise TimeoutError(f"{operation} timed out after {timeout_s:.0f}s") from exc


def get_llm(
    temperature: float = 0.7, 
    model_override: Optional[str] = None,
    provider_override: Optional[str] = None
) -> BaseChatModel:
    """Get LLM instance based on configuration.
    
    Args:
        temperature: Temperature for the LLM
        model_override: Optional model name to override config.model_name
        provider_override: Optional provider to override config.model_provider
        
    Returns:
        LLM instance (ChatOllama, ChatGoogleGenerativeAI, or ChatOpenAI)
    """
    model_name = model_override or config.model_name
    provider = provider_override or config.model_provider
    request_timeout = max(float(config.llm_request_timeout), 10.0)
    local_timeout = max(request_timeout, 120.0)
    max_retries = max(int(config.llm_max_retries), 0)
    
    if provider == "ollama":
        logger.info(f"Using Ollama model: {model_name}")
        return ChatOllama(
            model=model_name,
            base_url=config.ollama_base_url,
            temperature=temperature,
            num_ctx=8192,
            client_kwargs={"timeout": local_timeout},
        )
    elif provider == "openai":
        logger.info(f"Using OpenAI model: {model_name}")
        return ChatOpenAI(
            model=model_name,
            base_url=f"{config.openai_base_url}/v1",
            api_key=config.openai_api_key,
            temperature=temperature,
            timeout=request_timeout,
            max_retries=max_retries,
        )
    elif provider == "llamacpp":
        logger.info(f"Using llama.cpp server model: {model_name}")
        return ChatOpenAI(
            model=model_name,
            base_url=f"{config.llamacpp_base_url}/v1",
            api_key="not-needed",
            temperature=temperature,
            timeout=local_timeout,
            max_retries=max_retries,
        )
    elif provider == "groq":
        logger.info(f"Using Groq model: {model_name}")
        groq_kwargs: Dict[str, Any] = {
            "model": model_name,
            "groq_api_key": config.groq_api_key,
            "temperature": temperature,
            "timeout": request_timeout,
            "max_retries": max_retries,
        }
        if "gpt-oss" in model_name.lower():
            groq_kwargs["reasoning_effort"] = "low"
        return ChatGroq(**groq_kwargs)
    else:  # gemini
        logger.info(f"Using Gemini model: {model_name}")
        return ChatGoogleGenerativeAI(
            model=model_name,
            google_api_key=config.google_api_key,
            temperature=temperature,
            timeout=request_timeout,
            max_retries=max_retries,
        )


# =============================================================================
# Research Planner Agent
# =============================================================================

class ResearchPlanner:
    """Autonomous agent responsible for planning research strategy."""
    
    def __init__(self, llm: Optional[BaseChatModel] = None, max_retries: int = 3):
        self.llm = llm or get_llm(temperature=0.7)
        self.max_retries = max_retries
        
    async def plan(self, state: ResearchState) -> Dict[str, Any]:
        """Create a research plan with structured LLM output.
        
        Returns dict with updates that LangGraph will merge into state.
        """
        logger.info(f"Planning research for: {state.research_topic}")
        
        await emit_planning_start(state.research_topic)
        
        system_prompt = PLANNER_SYSTEM_PROMPT.format(
            max_queries=config.max_search_queries,
            max_sections=config.max_report_sections
        )
        
        prompt = ChatPromptTemplate.from_messages([
            ("system", system_prompt),
            ("human", PLANNER_USER_TEMPLATE)
        ])
        
        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                chain = prompt | self.llm | JsonOutputParser()
                
                input_text = f"{state.research_topic} {config.max_search_queries} {config.max_report_sections}"
                input_tokens = estimate_tokens(input_text)
                
                result = await _invoke_chain_with_timeout(
                    chain,
                    {
                        "topic": state.research_topic,
                        "max_queries": config.max_search_queries,
                        "max_sections": config.max_report_sections
                    },
                    operation="Research planning",
                )
                
                duration = time.time() - start_time
                output_tokens = estimate_tokens(str(result))
                
                call_detail = {
                    'agent': 'ResearchPlanner',
                    'operation': 'plan',
                    'model': config.model_name,
                    'input_tokens': input_tokens,
                    'output_tokens': output_tokens,
                    'duration': round(duration, 2),
                    'attempt': attempt + 1
                }
                
                if not all(key in result for key in ["topic", "objectives", "search_queries", "report_outline"]):
                    raise PlanningError("Invalid plan structure returned")
                
                if not result["search_queries"]:
                    raise PlanningError("No search queries generated")
                
                plan = ResearchPlan(
                    topic=result["topic"],
                    objectives=result["objectives"][:5],
                    search_queries=[
                        SearchQuery(query=sq["query"], purpose=sq["purpose"])
                        for sq in result["search_queries"][:config.max_search_queries]
                    ],
                    report_outline=result["report_outline"][:config.max_report_sections]
                )
                
                logger.info(f"Created plan with {len(plan.search_queries)} queries (max: {config.max_search_queries})")
                logger.info(f"Report outline has {len(plan.report_outline)} sections (max: {config.max_report_sections})")
                
                await emit_planning_complete(len(plan.search_queries), len(plan.report_outline))
                
                return {
                    "plan": plan,
                    "current_stage": "searching",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + 1,
                    "total_input_tokens": state.total_input_tokens + input_tokens,
                    "total_output_tokens": state.total_output_tokens + output_tokens,
                    "llm_call_details": state.llm_call_details + [call_detail]
                }
                
            except Exception as e:
                logger.warning(f"Planning attempt {attempt + 1} failed: {str(e)}")
                if _is_fatal_llm_error(e) or attempt == self.max_retries - 1:
                    logger.error(f"Planning failed: {str(e)}")
                    await emit_error(f"Planning failed: {str(e)}")
                    return {
                        "error": f"Planning failed: {str(e)}",
                        "iterations": state.iterations + 1
                    }
                else:
                    await asyncio.sleep(2 ** attempt)
        
        return {
            "error": "Planning failed: Maximum retries exceeded",
            "iterations": state.iterations + 1
        }


# =============================================================================
# Research Searcher Agent
# =============================================================================

class ResearchSearcher:
    """Autonomous agent responsible for executing research searches."""
    
    def __init__(
        self, 
        llm: Optional[BaseChatModel] = None,
        credibility_scorer: Optional[CredibilityScorer] = None,
        max_retries: int = 3
    ):
        self.llm = llm or get_llm(temperature=0.3)
        self.tools = get_research_tools(agent_type="search")
        self.credibility_scorer = credibility_scorer or CredibilityScorer()
        self.max_retries = max_retries
        
    async def search(self, state: ResearchState) -> Dict[str, Any]:
        """Autonomously execute research searches using tools.
        
        Returns dict with search results that LangGraph will merge into state.
        """
        if not state.plan:
            await emit_error("No research plan available")
            return {"error": "No research plan available"}
        
        logger.info(f"Autonomous agent researching: {len(state.plan.search_queries)} planned queries")
        
        total_queries = len(state.plan.search_queries)
        for i, query in enumerate(state.plan.search_queries, 1):
            await emit_search_start(query.query, i, total_queries)
        
        max_searches = config.max_search_queries
        max_results_per_search = config.max_search_results_per_query
        expected_total_results = max_searches * max_results_per_search
        
        system_prompt = SEARCHER_SYSTEM_PROMPT.format(
            max_searches=max_searches,
            max_results_per_search=max_results_per_search,
            expected_total_results=expected_total_results
        )
        
        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                
                from src.utils.tools import _search_impl, _extractor_impl
                
                search_tasks = [
                    _search_impl.search_async(q.query)
                    for q in state.plan.search_queries
                ]
                results_nested = await asyncio.gather(*search_tasks, return_exceptions=True)
                
                search_results = []
                seen_urls = set()
                for res_list in results_nested:
                    if isinstance(res_list, list):
                        for r in res_list:
                            if hasattr(r, 'url') and r.url and r.url not in seen_urls:
                                seen_urls.add(r.url)
                                search_results.append(r)
                
                max_urls_to_extract = config.max_search_results_per_query * len(state.plan.search_queries)
                extraction_tasks = [
                    _extractor_impl.extract_content_async(r.url)
                    for r in search_results[:max_urls_to_extract]
                ]
                extracted_contents = await asyncio.gather(*extraction_tasks, return_exceptions=True)
                for r, content in zip(search_results[:max_urls_to_extract], extracted_contents):
                    if isinstance(content, str) and content:
                        r.content = content
                
                duration = time.time() - start_time
                input_tokens = 0
                output_tokens = 0
                
                logger.info(f"Direct parallel search collected {len(search_results)} results in {duration:.2f}s")
                
                total_extracted_chars = sum(
                    len(r.content) if r.content else 0 
                    for r in search_results
                )
                extracted_count = sum(1 for r in search_results if r.content)
                
                await emit_extraction_complete(extracted_count, total_extracted_chars)
                
                if not search_results:
                    await emit_error("Search did not collect any results")
                    raise SearchError("Search did not collect any results")
            
                scored_results = self.credibility_scorer.score_search_results(search_results)
                
                filtered_scored = [
                    item for item in scored_results
                    if item['credibility']['score'] >= config.min_credibility_score
                ]
                
                credibility_scores = [item['credibility'] for item in filtered_scored]
                sorted_results = [item['result'] for item in filtered_scored]

                # Avoid silent empty-report termination if credibility filtering leaves < 2 results.
                if len(sorted_results) < 2 and len(scored_results) >= 2:
                    logger.warning(
                        f"Credibility filter ({config.min_credibility_score}) left {len(sorted_results)} results; "
                        f"retaining top {min(len(scored_results), 3)} scored results"
                    )
                    top_scored = scored_results[:min(len(scored_results), 3)]
                    credibility_scores = [item['credibility'] for item in top_scored]
                    sorted_results = [item['result'] for item in top_scored]
                elif not sorted_results:
                    raise SearchError(
                        f"No search results met the minimum credibility score ({config.min_credibility_score})."
                    )
                
                logger.info(f"Filtered {len(search_results)} -> {len(sorted_results)} results (min_credibility={config.min_credibility_score})")
                
                for q in state.plan.search_queries:
                    q.completed = True
                
                call_detail = {
                    'agent': 'ResearchSearcher',
                    'operation': 'autonomous_search',
                    'model': config.model_name,
                    'input_tokens': input_tokens,
                    'output_tokens': output_tokens,
                    'duration': round(duration, 2),
                    'results_count': len(sorted_results),
                    'original_results_count': len(search_results),
                    'min_credibility_score': config.min_credibility_score,
                    'attempt': attempt + 1
                }
                
                return {
                    "search_results": sorted_results,
                    "credibility_scores": credibility_scores,
                    "current_stage": "synthesizing",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + 1,
                    "total_input_tokens": state.total_input_tokens + input_tokens,
                    "total_output_tokens": state.total_output_tokens + output_tokens,
                    "llm_call_details": state.llm_call_details + [call_detail]
                }
                
            except Exception as e:
                logger.warning(f"Search attempt {attempt + 1} failed: {str(e)}")
                if attempt == self.max_retries - 1:
                    logger.error(f"Search failed after {self.max_retries} attempts")
                    await emit_error(f"Search failed: {str(e)}")
                    return {
                        "error": f"Search failed: {str(e)}",
                        "iterations": state.iterations + 1
                    }
                else:
                    await asyncio.sleep(2 ** attempt)
        
        return {
            "error": "Search failed: Maximum retries exceeded",
            "iterations": state.iterations + 1
        }
    
    def _extract_results_from_messages(self, messages: list) -> List[SearchResult]:
        """Extract search results from agent messages."""
        search_results = []
        
        for msg in messages:
            if hasattr(msg, 'name') and msg.name == 'web_search':
                try:
                    content = msg.content
                    if isinstance(content, str):
                        tool_results = json.loads(content)
                    else:
                        tool_results = content
                    
                    if isinstance(tool_results, list):
                        for item in tool_results:
                            if isinstance(item, dict):
                                search_results.append(SearchResult(
                                    query=item.get('query', ''),
                                    title=item.get('title', ''),
                                    url=item.get('url', ''),
                                    snippet=item.get('snippet', ''),
                                    content=None
                                ))
                except Exception as e:
                    logger.warning(f"Error parsing tool result: {e}")
            
            if hasattr(msg, 'name') and msg.name == 'extract_webpage_content':
                try:
                    content = msg.content
                    if search_results and content:
                        for sr in reversed(search_results):
                            if not sr.content:
                                sr.content = content
                                break
                except Exception as e:
                    logger.warning(f"Error updating content: {e}")
        
        return search_results


# =============================================================================
# Research Synthesizer Agent
# =============================================================================

class ResearchSynthesizer:
    """Autonomous agent responsible for synthesizing research findings."""
    
    def __init__(self, llm: Optional[BaseChatModel] = None, max_retries: int = 3):
        self.llm = llm or get_llm(temperature=0.3, model_override=config.summarization_model)
        self.tools = get_research_tools(agent_type="synthesis")
        self.max_retries = max_retries
        
    async def synthesize(self, state: ResearchState) -> Dict[str, Any]:
        """Autonomously synthesize key findings using tools and reasoning.
        
        Returns dict with key findings that LangGraph will merge into state.
        """
        logger.info(f"Synthesizing findings from {len(state.search_results)} results")
        
        if not state.search_results:
            await emit_error("No search results to synthesize")
            return {"error": "No search results to synthesize"}
        
        await emit_synthesis_start(len(state.search_results))
        
        max_results = 20
        
        for attempt in range(self.max_retries):
            try:
                start_time = time.time()
                
                current_max = max(5, max_results - (attempt * 5))
                
                results_to_use = state.search_results[:current_max]
                credibility_scores_to_use = state.credibility_scores[:current_max] if state.credibility_scores else []
                
                results_text = self._format_results_text(results_to_use, credibility_scores_to_use)
                
                input_message = SYNTHESIZER_USER_TEMPLATE.format(
                    topic=state.research_topic,
                    results=results_text
                )
                
                input_tokens = estimate_tokens(input_message)
                
                prompt = ChatPromptTemplate.from_messages([
                    ("system", SYNTHESIZER_SYSTEM_PROMPT),
                    ("human", "{input}")
                ])
                chain = prompt | self.llm | StrOutputParser()
                output_text = await _invoke_chain_with_timeout(
                    chain,
                    {"input": input_message},
                    operation="Research synthesis",
                )
                if not isinstance(output_text, str):
                    output_text = str(output_text)
                
                duration = time.time() - start_time
                output_tokens = estimate_tokens(output_text)
                
                call_detail = {
                    'agent': 'ResearchSynthesizer',
                    'operation': 'autonomous_synthesis',
                    'model': config.summarization_model,
                    'input_tokens': input_tokens,
                    'output_tokens': output_tokens,
                    'duration': round(duration, 2),
                    'attempt': attempt + 1
                }
                
                key_findings = self._extract_findings(output_text, state.search_results)
                
                logger.info(f"Extracted {len(key_findings)} key findings")
                
                await emit_synthesis_complete(len(key_findings))
                
                return {
                    "key_findings": key_findings,
                    "current_stage": "reporting",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + 1,
                    "total_input_tokens": state.total_input_tokens + input_tokens,
                    "total_output_tokens": state.total_output_tokens + output_tokens,
                    "llm_call_details": state.llm_call_details + [call_detail]
                }
                
            except Exception as e:
                logger.warning(f"Synthesis attempt {attempt + 1} failed: {str(e)}")
                if _is_fatal_llm_error(e) or attempt == self.max_retries - 1:
                    logger.error(f"Synthesis failed: {str(e)}")
                    await emit_error(f"Synthesis failed: {str(e)}")
                    return {
                        "error": f"Synthesis failed: {str(e)}",
                        "iterations": state.iterations + 1
                    }
                else:
                    await asyncio.sleep(2 ** attempt)
        
        return {
            "error": "Synthesis failed: Maximum retries exceeded",
            "iterations": state.iterations + 1
        }
    
    def _format_results_text(self, results: list, credibility_scores: list) -> str:
        """Format search results with credibility information."""
        if len(results) != len(credibility_scores):
            return "\n\n".join([
                f"[{i+1}] {r.title}\nURL: {r.url}\nSnippet: {r.snippet}\n" +
                (f"Content: {r.content[:300]}..." if r.content else "")
                for i, r in enumerate(results)
            ])
        
        return "\n\n".join([
            f"[{i+1}] {r.title}\n"
            f"URL: {r.url}\n"
            f"Credibility: {cred.get('level', 'unknown').upper()} (Score: {cred.get('score', 'N/A')}/100) - {', '.join(cred.get('factors', []))}\n"
            f"Snippet: {r.snippet}\n" +
            (f"Content: {r.content[:300]}..." if r.content else "")
            for i, (r, cred) in enumerate(zip(results, credibility_scores))
        ])
    
    def _extract_findings(self, output_text: str, search_results: list) -> List[str]:
        """Extract key findings from synthesis output."""
        key_findings: List[str] = []

        # Prefer fenced JSON code blocks or the outermost JSON array so inline [1] citations
        # inside finding strings don't prematurely terminate the match.
        candidates = []
        fenced_match = re.search(r'```(?:json)?\s*(\[[\s\S]*?\])\s*```', output_text, re.IGNORECASE)
        if fenced_match:
            candidates.append(fenced_match.group(1))
        first_bracket = output_text.find('[')
        last_bracket = output_text.rfind(']')
        if first_bracket != -1 and last_bracket > first_bracket:
            candidates.append(output_text[first_bracket:last_bracket + 1])

        for candidate in candidates:
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, list):
                    extracted = [str(f).strip() for f in parsed if str(f).strip() and len(str(f).strip()) > 15]
                    if extracted:
                        key_findings = extracted[:15]
                        break
            except json.JSONDecodeError:
                continue

        if not key_findings:
            lines = output_text.split('\n')
            for line in lines:
                line = line.strip().lstrip('-').lstrip('*').lstrip('>').strip()
                line = re.sub(r'^\d+\.\s*', '', line)
                if len(line) > 30 and not line.startswith('[') and not line.startswith(']'):
                    key_findings.append(line)
            key_findings = key_findings[:15]
        
        if not key_findings and search_results:
            logger.warning("Agent produced no findings, creating basic ones from results")
            key_findings = [
                f"{r.title}: {r.snippet[:100]}..."
                for r in search_results[:10]
                if r.snippet
            ]
        
        return key_findings


# =============================================================================
# Report Writer Agent
# =============================================================================

class ReportWriter:
    """Autonomous agent responsible for writing research reports."""
    
    def __init__(
        self, 
        llm: Optional[BaseChatModel] = None,
        citation_formatter: Optional[CitationFormatter] = None,
        citation_style: str = 'apa',
        max_retries: int = 2
    ):
        self.llm = llm or get_llm(temperature=0.7)
        self.tools = get_research_tools(agent_type="writing")
        self.max_retries = max_retries
        self.citation_style = citation_style
        self.citation_formatter = citation_formatter or CitationFormatter()
        
    async def write_report(self, state: ResearchState) -> Dict[str, Any]:
        """Write the final research report with validation and retry.
        
        Returns dict with report data that LangGraph will merge into state.
        """
        logger.info("Writing final report")
        
        if not state.plan or not state.key_findings:
            await emit_error("Insufficient data for report generation")
            return {"error": "Insufficient data for report generation"}
        
        await emit_writing_start(len(state.plan.report_outline))
        
        report_llm_calls = 0
        report_input_tokens = 0
        report_output_tokens = 0
        report_call_details = []
        
        for attempt in range(self.max_retries):
            try:
                report_sections = []
                outline = state.plan.report_outline
                total_sections = len(outline)
                batch_size = 4
                batches = [
                    (idx + 1, outline[idx:idx + batch_size])
                    for idx in range(0, total_sections, batch_size)
                ]

                for start_idx, batch_titles in batches:
                    if len(batch_titles) > 1:
                        end_idx = start_idx + len(batch_titles) - 1
                        label = f"Sections {start_idx}-{end_idx}: {batch_titles[0]}"
                    else:
                        label = batch_titles[0]
                    await emit_writing_section(label, start_idx, total_sections)

                    batch_results, batch_detail = await self._write_sections_batch(
                        state.research_topic,
                        batch_titles,
                        state.key_findings,
                        state.search_results,
                        start_idx=start_idx,
                        total_sections=total_sections,
                    )
                    if batch_detail:
                        report_llm_calls += 1
                        report_input_tokens += batch_detail['input_tokens']
                        report_output_tokens += batch_detail['output_tokens']
                        report_call_details.append(batch_detail)

                    for offset, title in enumerate(batch_titles):
                        section = batch_results.get(title)
                        if section is None:
                            await emit_writing_section(title, start_idx + offset, total_sections)
                            section, section_tokens = await self._write_section(
                                state.research_topic,
                                title,
                                state.key_findings,
                                state.search_results,
                                section_idx=start_idx + offset,
                                total_sections=total_sections,
                            )
                            if section_tokens:
                                report_llm_calls += 1
                                report_input_tokens += section_tokens['input_tokens']
                                report_output_tokens += section_tokens['output_tokens']
                                report_call_details.append(section_tokens)
                        if section:
                            report_sections.append(section)
                
                if not report_sections:
                    raise ReportGenerationError("No report sections generated")
                
                temp_state = ResearchState(
                    research_topic=state.research_topic,
                    plan=state.plan,
                    report_sections=report_sections,
                    search_results=state.search_results
                )
                
                final_report = self._compile_report(temp_state)
                
                if state.search_results:
                    final_report = self.citation_formatter.update_report_citations(
                        final_report,
                        style=self.citation_style,
                        search_results=state.search_results
                    )
                
                if state.credibility_scores:
                    high_cred_sources = [
                        i+1 for i, score in enumerate(state.credibility_scores)
                        if score.get('level') == 'high'
                    ]
                    if high_cred_sources:
                        final_report += f"\n\n---\n\n**Note:** {len(high_cred_sources)} high-credibility sources were prioritized in this research."
                
                if len(final_report) < 500:
                    raise ReportGenerationError("Report too short - insufficient content")
                
                logger.info(f"Report generation complete: {len(final_report)} chars")
                
                await emit_writing_complete(len(final_report))
                
                return {
                    "report_sections": report_sections,
                    "final_report": final_report,
                    "current_stage": "complete",
                    "iterations": state.iterations + 1,
                    "llm_calls": state.llm_calls + report_llm_calls,
                    "total_input_tokens": state.total_input_tokens + report_input_tokens,
                    "total_output_tokens": state.total_output_tokens + report_output_tokens,
                    "llm_call_details": state.llm_call_details + report_call_details
                }
                
            except Exception as e:
                logger.warning(f"Report attempt {attempt + 1} failed: {str(e)}")
                if _is_fatal_llm_error(e) or attempt == self.max_retries - 1:
                    logger.error(f"Report generation failed: {str(e)}")
                    await emit_error(f"Report generation failed: {str(e)}")
                    return {
                        "error": f"Report writing failed: {str(e)}",
                        "iterations": state.iterations + 1
                    }
                else:
                    await asyncio.sleep(2 ** attempt)
        
        return {
            "error": "Report generation failed: Maximum retries exceeded",
            "iterations": state.iterations + 1
        }
    
    async def _write_sections_batch(
        self,
        topic: str,
        section_titles: List[str],
        findings: List[str],
        search_results: List,
        start_idx: int,
        total_sections: int,
    ) -> tuple[Dict[str, Optional[ReportSection]], Optional[Dict[str, Any]]]:
        """Write multiple report sections in a single LLM call to cut token overhead and latency."""
        if len(section_titles) <= 1:
            return {}, None

        logger.info(f"Writing batch of {len(section_titles)} sections starting at {start_idx}/{total_sections}")

        system_prompt = WRITER_SYSTEM_PROMPT.format(min_words=config.min_section_words)
        prompt = ChatPromptTemplate.from_messages([
            ("system", system_prompt),
            ("human", "{input}")
        ])

        sources_context = ""
        if search_results:
            sources_context = "\nAvailable Sources for Citation:\n" + "\n".join(
                f"[{i+1}] {r.title} ({r.url})"
                for i, r in enumerate(search_results[:15])
            )

        input_message = WRITER_BATCH_USER_TEMPLATE.format(
            topic=topic,
            min_words=config.min_section_words,
            findings=chr(10).join(f"- {f}" for f in findings),
            sources_context=sources_context,
            sections_list=chr(10).join(f"- {t}" for t in section_titles),
        )
        input_tokens = estimate_tokens(input_message)
        chain = prompt | self.llm | StrOutputParser()

        for attempt in range(2):
            try:
                start_time = time.time()
                raw_output = await _invoke_chain_with_timeout(
                    chain,
                    {"input": input_message},
                    operation=f"Writing sections {start_idx}-{start_idx + len(section_titles) - 1}",
                )
                if not isinstance(raw_output, str):
                    raw_output = str(raw_output)

                duration = time.time() - start_time
                output_tokens = estimate_tokens(raw_output)
                call_detail = {
                    'agent': 'ReportWriter',
                    'operation': f'write_batch_{start_idx}_{start_idx + len(section_titles) - 1}',
                    'model': config.model_name,
                    'input_tokens': input_tokens,
                    'output_tokens': output_tokens,
                    'duration': round(duration, 2)
                }

                parsed = self._parse_batch_sections(raw_output, section_titles, search_results)
                logger.info(
                    f"Batch {start_idx}-{start_idx + len(section_titles) - 1} produced "
                    f"{len(parsed)}/{len(section_titles)} sections in {duration:.2f}s"
                )
                return parsed, call_detail
            except Exception as e:
                if _is_fatal_llm_error(e):
                    raise
                if attempt == 1:
                    logger.warning(f"Batch write failed ({str(e)}); falling back to per-section writes")
                    return {}, None
                delay_s = 8.0 if _is_rate_limit_error(e) else 2.0
                logger.warning(f"Transient batch write error ({str(e)}); retrying in {delay_s:.0f}s")
                await emit_writing_section(
                    f"Retrying sections {start_idx}-{start_idx + len(section_titles) - 1}",
                    start_idx,
                    total_sections,
                )
                await asyncio.sleep(delay_s)

        return {}, None

    def _parse_batch_sections(
        self,
        raw_output: str,
        section_titles: List[str],
        search_results: List,
    ) -> Dict[str, Optional[ReportSection]]:
        """Split a batched LLM response into individual ReportSection objects."""
        pattern = re.compile(r'(?:^|\n)[#*\s]*<<<SECTION:\s*(.+?)\s*>>>[*#\s]*')
        matches = list(pattern.finditer(raw_output))
        if not matches:
            return {}

        chunks_by_marker: List[tuple[str, str]] = []
        for idx, match in enumerate(matches):
            start = match.end()
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_output)
            chunks_by_marker.append((match.group(1).strip(), raw_output[start:end].strip()))

        norm_map = {t.strip().lower(): t for t in section_titles}
        parsed: Dict[str, Optional[ReportSection]] = {}

        for idx, (marker_title, body) in enumerate(chunks_by_marker):
            target_title = norm_map.get(marker_title.lower())
            if target_title is None and idx < len(section_titles) and section_titles[idx] not in parsed:
                target_title = section_titles[idx]
            if target_title is None or len(body) < 50:
                continue

            citations = re.findall(r'\[(\d+)\]', body)
            source_urls = []
            for cite_num in set(citations):
                src_idx = int(cite_num) - 1
                if 0 <= src_idx < len(search_results):
                    source_urls.append(search_results[src_idx].url)

            parsed[target_title] = ReportSection(
                title=target_title,
                content=body,
                sources=source_urls,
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
    ) -> tuple:
        """Write a single report section with bounded timeout and single transient retry."""
        logger.info(f"Writing section: {section_title}")
        
        system_prompt = WRITER_SYSTEM_PROMPT.format(min_words=config.min_section_words)
        
        prompt = ChatPromptTemplate.from_messages([
            ("system", system_prompt),
            ("human", "{input}")
        ])
        
        sources_context = ""
        if search_results:
            sources_context = "\nAvailable Sources for Citation:\n" + "\n".join(
                f"[{i+1}] {r.title} ({r.url})"
                for i, r in enumerate(search_results[:15])
            )
        
        input_message = WRITER_USER_TEMPLATE.format(
            topic=topic,
            section_title=section_title,
            min_words=config.min_section_words,
            findings=chr(10).join(f"- {f}" for f in findings),
            sources_context=sources_context
        )
        
        input_tokens = estimate_tokens(input_message)
        chain = prompt | self.llm | StrOutputParser()

        section_attempts = 2
        for attempt in range(section_attempts):
            try:
                start_time = time.time()
                content = await _invoke_chain_with_timeout(
                    chain,
                    {"input": input_message},
                    operation=f"Writing section '{section_title}'",
                )
                
                if not isinstance(content, str):
                    content = str(content)
                
                duration = time.time() - start_time
                output_tokens = estimate_tokens(content)
                
                call_detail = {
                    'agent': 'ReportWriter',
                    'operation': f'write_section_{section_title[:30]}',
                    'model': config.model_name,
                    'input_tokens': input_tokens,
                    'output_tokens': output_tokens,
                    'duration': round(duration, 2)
                }
                
                if not content or len(content.strip()) < 50:
                    logger.warning(f"Section '{section_title}' generated insufficient content: {len(content)} chars")
                    if findings:
                        logger.info(f"Creating fallback content for section '{section_title}'")
                        content = f"\n\n{chr(10).join(findings[:3])}\n\n"
                    else:
                        logger.error(f"Cannot create section '{section_title}' - no content and no findings")
                        return None, None
                
                citations = re.findall(r'\[(\d+)\]', content)
                source_urls = []
                for cite_num in set(citations):
                    idx = int(cite_num) - 1
                    if 0 <= idx < len(search_results):
                        source_urls.append(search_results[idx].url)
                
                section = ReportSection(
                    title=section_title,
                    content=content,
                    sources=source_urls
                )
                
                logger.info(f"Successfully wrote section '{section_title}': {len(content)} chars")
                return section, call_detail
                
            except Exception as e:
                if _is_fatal_llm_error(e):
                    logger.error(f"Fatal error writing section '{section_title}': {str(e)}")
                    raise
                is_last_attempt = attempt == section_attempts - 1
                if is_last_attempt:
                    logger.error(f"Error writing section '{section_title}' after {section_attempts} attempts: {str(e)}")
                    return None, None
                delay_s = 8.0 if _is_rate_limit_error(e) else 2.0
                logger.warning(
                    f"Transient error writing section '{section_title}' ({str(e)}); retrying in {delay_s:.0f}s"
                )
                if section_idx is not None and total_sections is not None:
                    await emit_writing_section(
                        f"Retrying {section_title}",
                        section_idx,
                        total_sections,
                    )
                await asyncio.sleep(delay_s)

        return None, None
    
    def _compile_report(self, state: ResearchState) -> str:
        """Compile all sections into final report."""
        search_results = getattr(state, 'search_results', []) or []
        report_sections = getattr(state, 'report_sections', []) or []
        
        unique_sources = set()
        for result in search_results:
            if hasattr(result, 'url') and result.url:
                unique_sources.add(result.url)
        
        for section in report_sections:
            if hasattr(section, 'sources'):
                unique_sources.update(section.sources)
        
        source_count = len(unique_sources) if unique_sources else len(search_results)
        
        report_parts = [
            f"# {state.research_topic}\n",
            f"**Deep Research Report**\n",
            f"\n## Executive Summary\n",
            f"This report provides a comprehensive analysis of {state.research_topic}. ",
            f"The research was conducted across **{source_count} sources** ",
            f"and synthesized into **{len(report_sections)} key sections**.\n",
            f"\n## Research Objectives\n"
        ]
        
        if state.plan and hasattr(state.plan, 'objectives'):
            for i, obj in enumerate(state.plan.objectives, 1):
                report_parts.append(f"{i}. {obj}\n")
        
        report_parts.append("\n---\n")
        
        has_references_section = False
        for section in report_sections:
            content = section.content.strip()
            
            if "## References" in content or section.title.lower() == "references":
                has_references_section = True
            
            if content.startswith(f"## {section.title}"):
                report_parts.append(f"\n{content}\n\n")
            else:
                report_parts.append(f"\n## {section.title}\n\n")
                report_parts.append(content)
                report_parts.append("\n")
        
        if not has_references_section:
            report_parts.append("\n---\n\n## References\n\n")
        
        source_info = []
        seen_urls = set()
        
        for result in search_results:
            if hasattr(result, 'url') and result.url and result.url not in seen_urls:
                seen_urls.add(result.url)
                title = getattr(result, 'title', '')
                source_info.append((result.url, title))
        
        for section in report_sections:
            if hasattr(section, 'sources'):
                for url in section.sources:
                    if url not in seen_urls:
                        seen_urls.add(url)
                        source_info.append((url, ''))
        
        if not has_references_section:
            if source_info:
                style = self.citation_style.lower()
                format_fn = {
                    'apa': self.citation_formatter.format_apa,
                    'mla': self.citation_formatter.format_mla,
                    'chicago': self.citation_formatter.format_chicago,
                    'ieee': self.citation_formatter.format_ieee,
                }.get(style, self.citation_formatter.format_apa)
                for i, (url, title) in enumerate(source_info[:30], 1):
                    citation = format_fn(url, title)
                    report_parts.append(f"{i}. {citation}\n")
            else:
                report_parts.append("*No sources were available for this research.*\n")
        
        return "".join(report_parts)
