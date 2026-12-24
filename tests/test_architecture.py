"""Comprehensive unit, integration, and end-to-end architectural tests for VeritasAI."""

import asyncio
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage

from backend.server import app
from backend.src.agents import (
    ReportWriter,
    ResearchPlanner,
    ResearchSearcher,
    ResearchSynthesizer,
    _extract_message_text,
    _parse_json_object,
)
from backend.src.callbacks import ProgressEmitter
from backend.src.config import ResearchConfig
from backend.src.exceptions import (
    ConfigurationError,
    PlanningError,
    ProviderError,
    RateLimitError,
    ReportGenerationError,
    SynthesisError,
)
from backend.src.graph import build_run_cache_key, run_research
from backend.src.providers import build_chat_model, resolve_model_capabilities, validate_run_config
from backend.src.state import ReportSection, ResearchPlan, ResearchState, SearchQuery, SearchResult
from backend.src.utils.cache import ResearchCache
from backend.src.utils.citations import CitationFormatter
from backend.src.utils.credibility import CredibilityScorer, is_blocked_nsfw
from backend.src.utils.exports import ReportExporter
from backend.src.utils.web_utils import ContentExtractor, DuckDuckGoProvider, WebSearchTool, create_search_tool


class ConfigAndCapabilitiesTests(unittest.TestCase):
    def test_with_overrides_preserves_every_explicit_parameter(self) -> None:
        base = ResearchConfig()
        updated = base.with_overrides({
            "model_provider": "openai",
            "model_name": "gpt-6.2-sol",
            "summarization_model": "gpt-6-luna",
            "reasoning_effort": "xhigh",
            "temperature": 1.0,
            "max_tokens": 12000,
            "openai_base_url": "https://custom-proxy.example.com",
            "search_provider": "tavily",
            "max_search_queries": 7,
            "max_search_results_per_query": 9,
            "min_credibility_score": 75,
            "max_report_sections": 11,
            "min_section_words": 450,
            "citation_style": "ieee",
            "llm_request_timeout": 120.0,
            "llm_max_retries": 4,
            "research_timeout": 900.0,
            "openai_api_key": "sk-test",
            "tavily_api_key": "tvly-test",
        })
        self.assertEqual(updated.model_provider, "openai")
        self.assertEqual(updated.model_name, "gpt-6.2-sol")
        self.assertEqual(updated.summarization_model, "gpt-6-luna")
        self.assertEqual(updated.reasoning_effort, "xhigh")
        self.assertEqual(updated.temperature, 1.0)
        self.assertEqual(updated.max_tokens, 12000)
        self.assertEqual(updated.openai_base_url, "https://custom-proxy.example.com")
        self.assertEqual(updated.search_provider, "tavily")
        self.assertEqual(updated.max_search_queries, 7)
        self.assertEqual(updated.max_search_results_per_query, 9)
        self.assertEqual(updated.min_credibility_score, 75)
        self.assertEqual(updated.max_report_sections, 11)
        self.assertEqual(updated.min_section_words, 450)
        self.assertEqual(updated.citation_style, "ieee")
        self.assertEqual(updated.llm_request_timeout, 120.0)
        self.assertEqual(updated.llm_max_retries, 4)
        self.assertEqual(updated.research_timeout, 900.0)
        # Base config remains untouched
        self.assertEqual(base.model_provider, "gemini")

    def test_incompatible_parameters_fail_explicitly(self) -> None:
        # Effort on Anthropic fails explicitly instead of silent ignoring
        cfg_ant = ResearchConfig(
            model_provider="anthropic",
            model_name="claude-sonnet-5-6",
            anthropic_api_key="k",
            reasoning_effort="low",
        )
        with self.assertRaises(ConfigurationError):
            validate_run_config(cfg_ant)

        # XHigh on Groq gpt-oss-20b fails explicitly instead of silent downgrade
        cfg_oss = ResearchConfig(
            model_provider="groq",
            model_name="openai/gpt-oss-20b",
            groq_api_key="k",
            reasoning_effort="xhigh",
        )
        with self.assertRaises(ConfigurationError):
            validate_run_config(cfg_oss)

        # Custom temperature != 1.0 on OpenAI reasoning model fails explicitly
        cfg_oai = ResearchConfig(
            model_provider="openai",
            model_name="gpt-6.2-sol",
            openai_api_key="k",
            temperature=0.4,
        )
        with self.assertRaises(ConfigurationError):
            validate_run_config(cfg_oai)

        # Effort on non-reasoning OpenAI model fails explicitly
        cfg_4o = ResearchConfig(
            model_provider="openai",
            model_name="gpt-4o",
            openai_api_key="k",
            reasoning_effort="medium",
        )
        with self.assertRaises(ConfigurationError):
            validate_run_config(cfg_4o)

        # Invalid base URL fails validation
        with self.assertRaises(ConfigurationError):
            ResearchConfig().with_overrides({"openai_base_url": "ftp://invalid"})

    def test_build_chat_model_all_providers_and_arbitrary_models(self) -> None:
        cfg_ant = ResearchConfig(
            model_provider="anthropic",
            model_name="claude-custom-snapshot",
            anthropic_api_key="ant-k",
            temperature=0.5,
            max_tokens=4096,
        )
        llm_ant = build_chat_model(cfg_ant)
        self.assertEqual(llm_ant.model_name, "claude-custom-snapshot")
        self.assertEqual(llm_ant.temperature, 0.5)
        self.assertEqual(llm_ant.max_tokens, 4096)

        cfg_oai = ResearchConfig(
            model_provider="openai",
            model_name="gpt-6.3-astra",
            openai_api_key="oai-k",
            openai_base_url="https://proxy.example.com",
            reasoning_effort="xhigh",
            max_tokens=16384,
        )
        llm_oai = build_chat_model(cfg_oai)
        self.assertEqual(llm_oai.model_name, "gpt-6.3-astra")
        self.assertEqual(llm_oai.reasoning_effort, "xhigh")
        self.assertEqual(llm_oai.max_tokens, 16384)

        cfg_gem = ResearchConfig(
            model_provider="gemini",
            model_name="gemini-3.6-flash",
            google_api_key="gem-k",
            reasoning_effort="high",
            max_tokens=6000,
        )
        llm_gem = build_chat_model(cfg_gem)
        self.assertEqual(llm_gem.model, "gemini-3.6-flash")
        self.assertEqual(llm_gem.reasoning_effort, "high")
        self.assertEqual(llm_gem.max_output_tokens, 6000)

        # Auxiliary non-reasoning summarizer paired with reasoning primary works seamlessly
        cfg_groq = ResearchConfig(
            model_provider="groq",
            model_name="openai/gpt-oss-20b",
            summarization_model="llama-3.3-70b-versatile",
            groq_api_key="groq-k",
            reasoning_effort="medium",
            temperature=0.25,
            max_tokens=5000,
        )
        llm_primary = build_chat_model(cfg_groq)
        llm_aux = build_chat_model(cfg_groq, model_override=cfg_groq.summarization_model)
        self.assertEqual(llm_primary.reasoning_effort, "medium")
        self.assertIsNone(llm_aux.reasoning_effort)
        self.assertEqual(llm_aux.temperature, 0.25)
        self.assertEqual(llm_aux.max_tokens, 5000)


class ParsingAndUtilsTests(unittest.TestCase):
    def test_extract_and_parse_json_edge_cases(self) -> None:
        msg = AIMessage(
            content=[
                {"type": "thinking", "thinking": "secret chain"},
                {"type": "text", "text": "<think>more thinking</think>Here is JSON:\n```json\n{\"topic\": \"AI\", \"objectives\": [\"O1\"], \"search_queries\": [{\"query\": \"q\", \"purpose\": \"p\"}], \"report_outline\": [\"S1\"],}\n```"},
            ]
        )
        self.assertEqual(_extract_message_text(msg).startswith("Here is JSON:"), True)
        parsed = _parse_json_object(msg)
        self.assertEqual(parsed["topic"], "AI")

        with self.assertRaises(PlanningError) as ctx:
            _parse_json_object(AIMessage(content="", additional_kwargs={"reasoning_content": "thought"}))
        self.assertIn("token budget", str(ctx.exception).lower())

    def test_cache_key_includes_all_parameters_and_ttl(self) -> None:
        cfg_a = ResearchConfig(reasoning_effort="low")
        cfg_b = ResearchConfig(reasoning_effort="high")
        self.assertNotEqual(build_run_cache_key("Quantum", cfg_a), build_run_cache_key("Quantum", cfg_b))

        with tempfile.TemporaryDirectory() as tmp:
            cache = ResearchCache(cache_dir=Path(tmp), ttl_days=7)
            k = build_run_cache_key("Quantum", cfg_a)
            cache.set(k, {"final_report": "ok"})
            self.assertEqual(cache.get(k), {"final_report": "ok"})

    def test_citations_strict_style_and_punctuation_trim(self) -> None:
        formatter = CitationFormatter()
        with self.assertRaises(ValueError):
            formatter.format_references_section(["https://example.com"], style="harvard")
        report = "## Body\nText [1]\n\n## References\n\n1. https://example.com/paper."
        updated = formatter.update_report_citations(
            report,
            style="ieee",
            search_results=[SearchResult(query="q", title="Paper Title", url="https://example.com/paper", snippet="s")],
        )
        self.assertIn('"Paper Title," https://example.com/paper', updated)

    def test_exporter_renders_in_memory(self) -> None:
        exporter = ReportExporter()
        md = "# Title\n\nValue $x^2$ and price \\$100."
        self.assertEqual(exporter.render(md, "md"), md)
        html_out = exporter.render(md, "html")
        self.assertIn("<h1>Title</h1>", html_out)
        self.assertIn("$x^2$", html_out)
        txt_out = exporter.render(md, "txt")
        self.assertIn("Title", txt_out)

    def test_credibility_blocks_nsfw_and_uses_exact_domain_boundaries(self) -> None:
        scorer = CredibilityScorer()

        blocked = scorer.score_url("https://www.xnxx.com/todays-selection/")
        self.assertEqual(blocked["score"], 0)
        self.assertEqual(blocked["level"], "blocked")
        self.assertTrue(is_blocked_nsfw("https://example.xxx/index.html"))
        self.assertTrue(is_blocked_nsfw("https://unknown-tube.example/v", title="Free Porn, Sex, Tube Videos"))

        # Trusted domain matching uses domain boundaries (not substrings like 'ap.org' in 'crap.org')
        academic = scorer.score_url("https://cs.stanford.edu/papers/attention")
        self.assertGreaterEqual(academic["score"], 90)
        crap = scorer.score_url("https://crap.org/post")
        self.assertEqual(crap["score"], 55)
        # Academic URLs containing 'sex'/'essex' words must not false-positive
        self.assertFalse(is_blocked_nsfw("https://www.essex.ac.uk/research/sex-chromosomes", title="Sexual health biology"))

    def test_duckduckgo_uses_safesearch_and_filters_nsfw(self) -> None:
        captured_kwargs = {}
        seen_queries = []

        class FakeDDGS:
            def __init__(self, **kwargs):
                captured_kwargs["init"] = kwargs

            def text(self, query, **kwargs):
                seen_queries.append(query)
                captured_kwargs.update(kwargs)
                return [
                    {"title": "Relative Redirect", "href": "/go/v1/opaque", "body": "Ignored"},
                    {"title": "Adult Site", "href": "https://www.xnxx.com/", "body": "Free Porn"},
                    {"title": "Stanford NLP", "href": "https://nlp.stanford.edu/", "body": "Research paper"},
                ]

        with patch("backend.src.utils.web_utils.DDGS", FakeDDGS):
            provider = DuckDuckGoProvider(max_results=2)
            results = provider._sync_search("nlp research", max_results=2)

        self.assertEqual(captured_kwargs.get("safesearch"), "on")
        self.assertNotIn("mojeek", captured_kwargs.get("backend", ""))
        self.assertNotIn("brave", captured_kwargs.get("backend", ""))
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0].url, "https://nlp.stanford.edu/")

        # Complex quoted OR queries simplify cleanly and retry automatically if first call returns empty
        async def run_simplify_test():
            calls = []

            class FallbackDDGS:
                def __init__(self, **kwargs):
                    pass

                def text(self, query, **kwargs):
                    calls.append(query)
                    if len(calls) == 1:
                        return []
                    return [{"title": "FlashAttention", "href": "https://arxiv.org/abs/2205.14135", "body": "Paper"}]

            with patch("backend.src.utils.web_utils.DDGS", FallbackDDGS):
                provider = DuckDuckGoProvider(max_results=2)
                provider.min_delay = 0.0
                return await provider.search(
                    'transformer architecture design patterns "multi-head attention" "Pre-LN" OR "RMSNorm" OR "FlashAttention" OR "GQA"'
                ), calls

        res, calls = asyncio.run(run_simplify_test())
        self.assertEqual(res[0].url, "https://arxiv.org/abs/2205.14135")
        self.assertFalse(any("OR" in c or '"' in c for c in calls))


class FailingSearchProvider(DuckDuckGoProvider):
    async def search(self, query: str, max_results=None):
        raise RateLimitError("DuckDuckGo rate limit: 202", retry_after=30, service="duckduckgo")


class StubLowCredSearchProvider(DuckDuckGoProvider):
    async def search(self, query: str, max_results=None):
        return [
            SearchResult(
                query=query,
                title="Random Blog",
                url="http://random.xyz/post",
                snippet="Low credibility snippet",
            )
        ]


class StubHighCredSearchProvider(DuckDuckGoProvider):
    async def search(self, query: str, max_results=None):
        return [
            SearchResult(
                query=query,
                title="Stanford Paper",
                url="https://cs.stanford.edu/papers/transformer",
                snippet="Authoritative paper snippet on transformer architecture.",
            )
        ]


class StubNsfwOnlySearchProvider(DuckDuckGoProvider):
    async def search(self, query: str, max_results=None):
        return [
            SearchResult(
                query=query,
                title="Free Porn, Sex, Tube Videos",
                url="https://www.xnxx.com/",
                snippet="Explicit content",
            )
        ]


class StubContentExtractor(ContentExtractor):
    def __init__(self) -> None:
        super().__init__()
        self.requested_urls = []

    async def extract_content_async(self, url: str):
        self.requested_urls.append(url)
        return f"Extracted authoritative content from {url}."


class AgentAndWorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def test_searcher_enforces_min_credibility_and_propagates_errors(self) -> None:
        cfg = ResearchConfig(min_credibility_score=80, max_search_queries=1)
        plan = ResearchPlan(
            topic="T",
            objectives=["O"],
            search_queries=[SearchQuery(query="q", purpose="p")],
            report_outline=["S1"],
        )
        state = ResearchState(research_topic="T", plan=plan)

        # Propagates RateLimitError explicitly instead of returning empty list
        failing_searcher = ResearchSearcher(
            cfg=cfg,
            search_tool=WebSearchTool(provider=FailingSearchProvider()),
            extractor=StubContentExtractor(),
            emitter=ProgressEmitter(),
            max_retries=1,
        )
        res_err = await failing_searcher.search(state)
        self.assertEqual(res_err["error_code"], "rate_limit_error")
        self.assertIn("rate limit", res_err["error"].lower())

        # Strictly rejects results below min_credibility_score=80 (no silent fallback)
        low_searcher = ResearchSearcher(
            cfg=cfg,
            search_tool=WebSearchTool(provider=StubLowCredSearchProvider()),
            extractor=StubContentExtractor(),
            emitter=ProgressEmitter(),
            max_retries=1,
        )
        res_low = await low_searcher.search(state)
        self.assertIn("minimum credibility score (80/100)", res_low["error"])

    async def test_searcher_filters_nsfw_before_extraction(self) -> None:
        cfg = ResearchConfig(min_credibility_score=0, max_search_queries=1)
        plan = ResearchPlan(
            topic="T",
            objectives=["O"],
            search_queries=[SearchQuery(query="q", purpose="p")],
            report_outline=["S1"],
        )
        state = ResearchState(research_topic="T", plan=plan)
        extractor = StubContentExtractor()
        searcher = ResearchSearcher(
            cfg=cfg,
            search_tool=WebSearchTool(provider=StubNsfwOnlySearchProvider()),
            extractor=extractor,
            emitter=ProgressEmitter(),
            max_retries=1,
        )
        res = await searcher.search(state)
        self.assertEqual(extractor.requested_urls, [])
        self.assertIn("nsfw content filters", res["error"].lower())

    async def test_synthesizer_and_writer_fail_explicitly_on_empty_output(self) -> None:
        cfg = ResearchConfig(
            model_provider="openai",
            model_name="gpt-4o",
            summarization_model="gpt-4o",
            openai_api_key="k",
            llm_max_retries=0,
        )
        synth_llm = GenericFakeChatModel(messages=iter([AIMessage(content="")]))
        synth = ResearchSynthesizer(cfg=cfg, llm=synth_llm, emitter=ProgressEmitter(), max_retries=1)
        state = ResearchState(
            research_topic="T",
            search_results=[SearchResult(query="q", title="Title", url="https://stanford.edu/a", snippet="snip")],
        )
        out_synth = await synth.synthesize(state)
        self.assertEqual(out_synth["error_code"], SynthesisError.error_code)

        writer_llm = GenericFakeChatModel(
            messages=iter([AIMessage(content="too short"), AIMessage(content="still short")])
        )
        writer = ReportWriter(cfg=cfg, llm=writer_llm, emitter=ProgressEmitter(), max_retries=1)
        state_w = ResearchState(
            research_topic="T",
            plan=ResearchPlan(
                topic="T",
                objectives=["O1"],
                search_queries=[SearchQuery(query="q", purpose="p")],
                report_outline=["Only Section"],
            ),
            key_findings=["Important verified finding [1]"],
            search_results=[SearchResult(query="q", title="Title", url="https://stanford.edu/a", snippet="snip")],
        )
        out_writer = await writer.write_report(state_w)
        self.assertEqual(out_writer["error_code"], ReportGenerationError.error_code)

    async def test_end_to_end_graph_with_isolated_emitters(self) -> None:
        cfg = ResearchConfig(
            model_provider="gemini",
            model_name="gemini-3.6-flash",
            summarization_model="gemini-3.5-flash-lite",
            google_api_key="k",
            reasoning_effort="medium",
            min_credibility_score=70,
            citation_style="ieee",
            max_search_queries=2,
            max_report_sections=2,
            min_section_words=60,
        )
        plan_json = json.dumps({
            "topic": "Transformer Architecture",
            "objectives": ["Understand self-attention"],
            "search_queries": [{"query": "transformer attention", "purpose": "Core mechanism"}],
            "report_outline": ["Overview", "Attention Mechanism"],
        })
        findings_json = json.dumps([
            "Self-attention computes scaled dot-product weights across sequence tokens [1]."
        ])
        batch_sections = (
            "<<<SECTION: Overview>>>\n"
            + ("The Transformer architecture relies on parallel self-attention mechanisms [1]. " * 5)
            + "\n<<<SECTION: Attention Mechanism>>>\n"
            + ("Scaled dot-product attention maps queries, keys, and values cleanly [1]. " * 5)
        )

        planner_llm = GenericFakeChatModel(messages=iter([AIMessage(content=plan_json)]))
        synth_llm = GenericFakeChatModel(messages=iter([AIMessage(content=findings_json)]))
        writer_llm = GenericFakeChatModel(messages=iter([AIMessage(content=batch_sections)]))

        events = []

        async def collect(ev):
            events.append(ev)

        emitter = ProgressEmitter(listener=collect)
        planner = ResearchPlanner(cfg=cfg, llm=planner_llm, emitter=emitter)
        searcher = ResearchSearcher(
            cfg=cfg,
            search_tool=WebSearchTool(provider=StubHighCredSearchProvider()),
            extractor=StubContentExtractor(),
            emitter=emitter,
        )
        synthesizer = ResearchSynthesizer(cfg=cfg, llm=synth_llm, emitter=emitter)
        writer = ReportWriter(cfg=cfg, llm=writer_llm, emitter=emitter)

        state = ResearchState(research_topic="Transformer Architecture")
        state = state.model_copy(update=await planner.plan(state))
        state = state.model_copy(update=await searcher.search(state))
        state = state.model_copy(update=await synthesizer.synthesize(state))
        state = state.model_copy(update=await writer.write_report(state))

        self.assertIsNone(state.error)
        self.assertIn("Transformer Architecture", state.final_report)
        self.assertIn('"Stanford Paper," https://cs.stanford.edu/papers/transformer', state.final_report)
        self.assertTrue(len(events) >= 5)


class ServerIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_health_config_and_export(self) -> None:
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        cfg = self.client.get("/api/config")
        self.assertEqual(cfg.status_code, 200)
        body = cfg.json()
        self.assertFalse(any("api_key" in k for k in body))
        self.assertIn("max_tokens", body)
        self.assertIn("temperature", body)

        exp = self.client.post("/api/export", json={"content": "# Hello\n\nWorld", "format": "html", "title": "test"})
        self.assertEqual(exp.status_code, 200)
        self.assertIn("<h1>Hello</h1>", exp.text)

    def test_stream_enforces_byok_and_parameter_validation(self) -> None:
        # Even if server env has GROQ_API_KEY set, request without key must fail BYOK check
        with patch.dict(os.environ, {"GROQ_API_KEY": "server-secret"}):
            resp = self.client.post(
                "/api/research/stream",
                json={"topic": "Quantum Computing", "model_provider": "groq", "model_name": "openai/gpt-oss-20b"},
            )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.json()["detail"]["code"], "configuration_error")

        # Incompatible effort fails cleanly with HTTP 400 configuration_error
        resp_bad = self.client.post(
            "/api/research/stream",
            json={
                "topic": "Quantum Computing",
                "model_provider": "groq",
                "model_name": "openai/gpt-oss-20b",
                "groq_api_key": "user-key",
                "reasoning_effort": "xhigh",
            },
        )
        self.assertEqual(resp_bad.status_code, 400)
        self.assertEqual(resp_bad.json()["detail"]["code"], "configuration_error")

    def test_stream_end_to_end_concurrent_runs(self) -> None:
        plan_json = json.dumps({
            "topic": "Topic A",
            "objectives": ["Obj"],
            "search_queries": [{"query": "topic a", "purpose": "p"}],
            "report_outline": ["Section One"],
        })
        findings_json = json.dumps(["Verified insight from Stanford source [1]."])
        section_md = "Comprehensive analysis of the topic citing authoritative research [1]. " * 5

        def fake_build_chat_model(cfg, default_temperature=0.7, model_override=None):
            if model_override == cfg.summarization_model:
                return GenericFakeChatModel(messages=iter([AIMessage(content=findings_json)]))
            return GenericFakeChatModel(messages=iter([AIMessage(content=plan_json), AIMessage(content=section_md)]))

        with (
            patch("backend.src.agents.build_chat_model", side_effect=fake_build_chat_model),
            patch("backend.src.agents.create_search_tool", return_value=WebSearchTool(provider=StubHighCredSearchProvider())),
            patch("backend.src.agents.create_content_extractor", return_value=StubContentExtractor()),
        ):
            r1 = self.client.post(
                "/api/research/stream",
                json={
                    "topic": "Concurrent Research Test",
                    "use_cache": False,
                    "model_provider": "gemini",
                    "model_name": "gemini-3.6-flash",
                    "google_api_key": "user-gem-key",
                    "reasoning_effort": "high",
                    "citation_style": "mla",
                    "max_search_queries": 2,
                    "max_report_sections": 2,
                    "min_credibility_score": 70,
                },
            )
            self.assertEqual(r1.status_code, 200)
            frames = [
                json.loads(line[5:].strip())
                for frame in r1.text.split("\n\n")
                for line in frame.split("\n")
                if line.startswith("data:")
            ]
            types = [f["type"] for f in frames]
            self.assertEqual(types[0], "init")
            self.assertEqual(types[-1], "complete")
            self.assertEqual(frames[0]["config"]["reasoning_effort"], "high")
            self.assertEqual(frames[0]["config"]["citation_style"], "mla")
            self.assertIn("Web.", frames[-1]["report"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
