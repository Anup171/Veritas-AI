# VeritasAI

**Stateless, Source-Verified Multi-Agent Deep Research Pipeline with Real-Time SSE Streaming & Mathematical Report Synthesis**

VeritasAI is an end-to-end research synthesis platform built on **LangGraph**, **FastAPI**, and **React + TypeScript**. It decomposes complex research questions into targeted web queries, extracts and credibility-scores primary sources, synthesizes grounded key findings, and compiles structured multi-section reports with formatted academic citations (**APA**, **MLA**, **Chicago**, **IEEE**) and native **KaTeX** mathematical typesetting.

---

## Table of Contents

1. [Problem Statement & Research Motivation](#problem-statement--research-motivation)
2. [Key Features & Capabilities](#key-features--capabilities)
3. [Website Demonstration Video](#website-demonstration-video)
4. [High-Level System Architecture](#high-level-system-architecture)
5. [End-to-End Execution Pipeline](#end-to-end-execution-pipeline)
6. [Technology Stack & Design Justification](#technology-stack--design-justification)
7. [Repository Structure](#repository-structure)
8. [Core Algorithms & Implementation Details](#core-algorithms--implementation-details)
9. [Data Flow & Persistence Architecture](#data-flow--persistence-architecture)
10. [Installation & Environment Setup](#installation--environment-setup)
11. [Configuration & Environment Variables](#configuration--environment-variables)
12. [Running the Application](#running-the-application)
13. [API Reference](#api-reference)
14. [Testing & Continuous Integration](#testing--continuous-integration)
15. [Deployment](#deployment)
16. [Limitations & Future Work](#limitations--future-work)
17. [References & Related Research](#references--related-research)

---

## Problem Statement & Research Motivation

Large Language Models (LLMs) routinely produce fluent summaries that omit provenance, hallucinate technical details, degrade mathematical notation into broken delimiters, or fail silently when incompatible inference parameters (such as unsupported `reasoning_effort` or `temperature` values) are passed across providers. Furthermore, multi-tenant web wrappers frequently store user API keys in shared server state, creating security and privacy friction for individual researchers.

### Research Objectives

VeritasAI investigates and implements a clean, modular reference architecture around five engineering objectives:

1. **Deterministic Multi-Stage Orchestration:** Separate planning, retrieval/extraction, cross-source synthesis, and batched section composition into explicit LangGraph nodes with typed shared state (`ResearchState`).
2. **Pre-Synthesis Provenance & Authority Filtering:** Score extracted web documents on a transparent `0–100` heuristic scale (`CredibilityScorer`) prior to synthesis so low-authority domains can be filtered out deterministically via `min_credibility_score`.
3. **Strict Parameter & Capability Validation:** Validate provider credentials, bounded numerical configuration (`ResearchConfig`), and model-specific parameter capabilities (`validate_model_parameters`) at the request boundary rather than failing mid-pipeline.
4. **Stateless Bring-Your-Own-Key (BYOK) Execution:** Persist API keys and model preferences locally in the user's browser (`localStorage`), inject them per request into isolated `ResearchConfig` instances without mutating process environment variables, and strip secrets from all API configuration snapshots (`SECRET_FIELDS`).
5. **High-Fidelity Mathematical & Citation Rendering:** Normalize LaTeX expressions in both Markdown synthesis prompts and frontend math preprocessing (`markdownMath.ts` + `remark-math` + `rehype-katex`), alongside multi-style academic reference formatting (`CitationFormatter`).

---

## Key Features & Capabilities

- **Multi-Provider LLM Orchestration:** Unified factory (`backend/src/providers.py`) supporting **Gemini** (`gemini-3.6-flash`, `gemini-3.5-flash-lite`), **OpenAI**, **Anthropic** (via OpenAI-compatible `https://api.anthropic.com/v1/` endpoint), and **Groq**, with independent primary and summarization models.
- **Capability-Filtered Reasoning & Parameter Controls:** Interactive composer controls (`EffortSelector`, `ResearchParamsPopover`) and `SettingsModal` validate `reasoning_effort` (`low`, `medium`, `high`, `xhigh`) and `temperature` against per-model capability definitions.
- **Dual Web Retrieval Backends + Resilience:** Async web search via **DuckDuckGo** (`ddgs`) or **Tavily** (`tavily-python`), protected by a stateful `CircuitBreaker`, paired with concurrent **HTTP/2** extraction (`httpx` + `BeautifulSoup`).
- **6-Stage Real-Time SSE Streaming:** Streams live progress events (`init`, `progress`, `error`, `complete`) across `plan`, `search`, `extract`, `synthesize`, `write`, and `complete` phases with 15-second keepalive comments and client `AbortController` cancellation.
- **Interactive Workspace & Exports:** Tabbed UI (`Report`, `Sources`, `Findings`, `Plan`), dark/light themes, local session history (up to 20 saved runs), one-click copy, and downloadable `.md`, `.html`, and `.txt` exports via `POST /api/export`.

---

## Website Demonstration Video

A full end-to-end walkthrough of the running web interface—covering provider/model/BYOK setup in `Settings`, reasoning effort and research scope tuning, live 6-stage SSE streaming, KaTeX equation rendering, `Sources`/`Findings`/`Plan` inspection, `.md` export, theme switching, and `localStorage` session history—is available under `docs/demo/`:

- **[Watch Demonstration Video (`docs/demo/veritas-ai-demo.mp4`)](docs/demo/veritas-ai-demo.mp4)** *(45.7s, 1280×720 H.264 MP4)*

> **Transparency Note:** The recorded local demonstration runs the authentic compiled React frontend (`frontend/dist`), FastAPI SSE backend (`backend/server.py`), LangGraph workflow (`backend/src/graph.py`), `CredibilityScorer`, `CitationFormatter`, and `ReportExporter`, while substituting deterministic mocked chat/search/extractor adapters in place of live paid external API keys during capture.

---

## High-Level System Architecture

The diagram below illustrates the client workspace, stateless FastAPI API boundary, LangGraph agent nodes, resilience utilities, external providers, local cache, and deployment topology (Render + Vercel):

![VeritasAI High-Level System Architecture](docs/diagrams/system-architecture.png)

- Editable source: [`docs/diagrams/system-architecture.mmd`](docs/diagrams/system-architecture.mmd)
- Vector export: [`docs/diagrams/system-architecture.svg`](docs/diagrams/system-architecture.svg)
- Raster export: [`docs/diagrams/system-architecture.png`](docs/diagrams/system-architecture.png)

### Component Responsibilities

| Layer | Module | Responsibility |
|---|---|---|
| **Frontend Workspace** | `frontend/src/App.tsx`, `components/` | Manages BYOK `localStorage` state (`veritas-user-settings-v1`, `veritas-history-v1`, `veritas-theme`), performs pre-flight key checks, streams SSE events via `fetch` + `AbortController`, and renders KaTeX Markdown reports. |
| **API Boundary** | `backend/server.py` | Exposes REST & SSE endpoints (`/api/health`, `/api/config`, `/api/research/stream`, `/api/export`), constructs isolated per-request `ResearchConfig` objects, validates parameters before streaming, and serves `frontend/dist` in single-origin builds. |
| **Graph & Agents** | `backend/src/graph.py`, `backend/src/agents.py` | Compiles and runs the 4-node `StateGraph` (`plan` → `search` → `synthesize` → `write`) inside `research_timeout` with per-run `ProgressEmitter` callbacks. |
| **Provider Abstraction** | `backend/src/providers.py` | Centralizes model capability resolution (`resolve_model_capabilities`), compatibility checks (`validate_model_parameters`), credential checks (`validate_run_config`), and LangChain `BaseChatModel` instantiation (`build_chat_model`). |
| **Retrieval & Scoring** | `backend/src/utils/web_utils.py`, `credibility.py` | Executes parallel search queries protected by `CircuitBreaker`, extracts clean body text via HTTP/2 + BeautifulSoup, and filters results against `min_credibility_score`. |
| **Formatting & Persistence** | `backend/src/utils/citations.py`, `exports.py`, `cache.py` | Formats APA/MLA/Chicago/IEEE reference sections, converts Markdown reports into HTML/plain-text exports, and reads/writes SHA-256 keyed cache records to `.cache/research/cache.json`. |

---

## End-to-End Execution Pipeline

The detailed pipeline diagram traces a research request from frontend pre-flight validation through FastAPI SSE setup, SHA-256 cache lookup, LangGraph DAG execution, failure branches, and client storage/export:

![VeritasAI End-to-End Execution Pipeline](docs/diagrams/execution-pipeline.png)

- Editable source: [`docs/diagrams/execution-pipeline.mmd`](docs/diagrams/execution-pipeline.mmd)
- Vector export: [`docs/diagrams/execution-pipeline.svg`](docs/diagrams/execution-pipeline.svg)
- Raster export: [`docs/diagrams/execution-pipeline.png`](docs/diagrams/execution-pipeline.png)

---

## Technology Stack & Design Justification

| Component | Technology | Version / Spec | Architectural Rationale |
|---|---|---|---|
| **Agent Orchestration** | `langgraph` + `langchain-core` | `>=0.2.57` / `>=0.3.13` | Explicit typed `StateGraph` transitions make every stage inspectable, testable, and cleanly bound to async progress callbacks. |
| **Backend API & SSE** | `fastapi` + `uvicorn[standard]` | `>=0.115.0` / `>=0.32.0` | Native async streaming (`StreamingResponse`) supports non-blocking LangGraph execution, keepalive heartbeats, and instant client disconnect cancellation. |
| **Configuration & Typing** | `pydantic` (Python) & TypeScript strict mode | `>=2.10.6` / `^5.7.2` | Enforces bounded numeric parameters and explicit `ConfigurationError` feedback across request boundaries. |
| **Web Retrieval** | `ddgs`, `tavily-python`, `httpx[http2]`, `beautifulsoup4` | HTTP/2 async client | Combines zero-key DuckDuckGo access and structured Tavily retrieval with high-concurrency async DOM text extraction. |
| **Frontend UI** | `react`, `vite`, `tailwindcss` v4 | `18.3.1` / `6.0.7` / `4.0.0` | Lightweight SPA bundle (`frontend/dist`) deployable independently on Vercel or served directly by FastAPI. |
| **Markdown & Math** | `react-markdown`, `remark-math`, `remark-gfm`, `rehype-katex`, `katex` | `9.0.1` / `0.19.1` | Renders GitHub-Flavored Markdown tables alongside deterministic inline and block LaTeX math after bracket normalization (`markdownMath.ts`). |

---

## Repository Structure

```text
VeritasAI/
├── .github/
│   └── workflows/
│       └── ci.yml                       # GitHub Actions CI (Python compileall/unittest + Frontend tsc/vite build)
├── backend/
│   ├── __init__.py
│   ├── cli.py                           # CLI entry point (veritas-cli / python -m backend.cli)
│   ├── requirements.txt                 # Python backend dependencies
│   ├── server.py                        # FastAPI REST + SSE server & SPA static fallback
│   └── src/
│       ├── __init__.py
│       ├── agents.py                    # ResearchPlanner, ResearchSearcher, ResearchSynthesizer, ReportWriter
│       ├── callbacks.py                 # Per-run thread-safe async ProgressEmitter
│       ├── config.py                    # ResearchConfig Pydantic model, bounds, snapshot & override helpers
│       ├── exceptions.py                # Typed domain errors (PlanningError, ProviderError, etc.)
│       ├── graph.py                     # LangGraph StateGraph wiring, SHA-256 cache key builder & run_research()
│       ├── providers.py                 # Capability checks, API key validation & build_chat_model()
│       ├── state.py                     # ResearchState, SearchResult, ExtractedContent, ResearchPlan TypedDicts
│       ├── prompts/                     # Stage-specific system & user prompt templates (planner, synthesizer, writer)
│       └── utils/
│           ├── cache.py                 # File-backed SHA-256 ResearchCache (.cache/research/cache.json)
│           ├── citations.py             # APA, MLA, Chicago, and IEEE CitationFormatter
│           ├── credibility.py           # Heuristic 0-100 CredibilityScorer
│           ├── exports.py               # Markdown, HTML, and plain-text ReportExporter
│           └── web_utils.py             # DuckDuckGo/Tavily WebSearchTool, CircuitBreaker & ContentExtractor
├── docs/
│   ├── demo/
│   │   └── veritas-ai-demo.mp4          # Recorded end-to-end UI & pipeline demonstration
│   └── diagrams/
│       ├── system-architecture.{mmd,svg,png}
│       └── execution-pipeline.{mmd,svg,png}
├── frontend/
│   ├── .env.example                     # Optional VITE_API_BASE_URL configuration template
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx                      # Root workspace state, localStorage persistence & SSE stream handling
│       ├── index.css                    # Design tokens, dark/light themes & KaTeX typography styling
│       ├── components/                  # EffortSelector, ResearchParamsPopover, SettingsModal, ReportWorkspace, etc.
│       ├── lib/
│       │   ├── api.ts                   # HTTP & SSE client helpers
│       │   └── markdownMath.ts          # Safe LaTeX delimiter normalization for remark-math/KaTeX
│       └── types/
│           └── research.ts              # Shared TypeScript interfaces & provider/model metadata
├── tests/
│   ├── __init__.py
│   └── test_architecture.py             # Unit, integration & SSE contract tests
├── pyproject.toml                       # Package metadata & veritas-cli entry point
├── render.yaml                          # Render Web Service deployment blueprint
├── vercel.json                          # Vercel SPA build & rewrite configuration
├── .gitignore
└── .vercelignore
```

---

## Core Algorithms & Implementation Details

### 1. Deterministic 4-Node LangGraph Workflow (`backend/src/graph.py` & `agents.py`)

Each run executes four sequential stages (`create_research_graph`):

1. **`plan` (`ResearchPlanner`):** Invokes `build_chat_model(cfg)` using `model_name`, strips reasoning `<think>` tags (`_parse_json_object`), and extracts `objectives`, `search_queries` (capped at `max_search_queries`), and `report_outline` (capped at `max_report_sections`).
2. **`search` (`ResearchSearcher`):** Runs `WebSearchTool.search_async` concurrently (`asyncio.gather`) across planned queries via DuckDuckGo or Tavily (with a `CircuitBreaker` opening after consecutive failures), deduplicates URLs, extracts full text in parallel via `ContentExtractor` (HTTP/2 + BeautifulSoup), scores each URL (`CredibilityScorer`), and retains sources meeting `min_credibility_score`.
3. **`synthesize` (`ResearchSynthesizer`):** Feeds top-ranked extracted sources (up to 15 sources) into `summarization_model` to extract structured, citation-grounded key findings (`List[str]`).
4. **`write` (`ReportWriter`):** Composes outline sections in batches of **4 sections per LLM call** using `<<<SECTION: Title>>>` delimiters to reduce round-trip latency, automatically issuing single-section fallback calls for any missing outline titles, appends formatted references (`CitationFormatter`), and enforces a minimum report length threshold (`>= 500` characters).

### 2. Heuristic Source Credibility Scoring (`backend/src/utils/credibility.py`)

`CredibilityScorer.score_url(url)` assigns every extracted URL a score clamped to `[0, 100]` starting from a baseline of `50`:

- **+30** for `TRUSTED_DOMAINS` (`.edu`, `.gov`, `.ac.uk`, `arxiv.org`, `ieee.org`, `nature.com`, `ncbi.nlm.nih.gov`, `who.int`, `reuters.com`, etc.)
- **-20** for `SUSPICIOUS_PATTERNS` (low-authority TLDs `.xyz`/`.tk`/`.ml`/`.ga`/`.cf`/`.gq`, URL shorteners, or personal blog hosts)
- **+5 / -10** for `https` vs non-HTTPS schemes
- **-5** for deep complex subdomains (`len(domain.split(".")) > 3`) on non-trusted hosts
- **+10** for academic URL paths (`/papers/`, `/research/`, `/publications/`)

Sources classify into `high` (`>= 70`), `medium` (`40–69`), or `low` (`< 40`), and any source below `cfg.min_credibility_score` is excluded before synthesis.

### 3. Per-Request Cache Keying & Browser Storage

- **Cache Key (`build_run_cache_key`):** Computes a SHA-256 hash over `{topic, model_provider, model_name, summarization_model, search_provider, reasoning_effort, temperature, max_tokens, openai_base_url, max_search_queries, max_search_results_per_query, min_credibility_score, max_report_sections, min_section_words, citation_style}`—strictly excluding API credentials—so identical public parameters reuse cached results cleanly without leaking credentials or stale parameter configurations.

---

## Data Flow & Persistence Architecture

VeritasAI intentionally avoids heavyweight relational databases in favor of lightweight, privacy-preserving storage boundaries:

| Storage Layer | Location / Key | Retention & Scope | Contents |
|---|---|---|---|
| **Client Credentials & Settings** | Browser `localStorage`: `veritas-user-settings-v1` | Persistent per browser | Selected provider, primary/summarizer models, search engine, citation format, effort, query/credibility limits, and user BYOK keys. Sent per request; never written to server disk. |
| **Client Research History** | Browser `localStorage`: `veritas-history-v1` | Up to 20 most recent sessions | Full completed `ResearchResult` snapshots (report markdown, sources, findings, plan, metrics). |
| **Client Theme Preference** | Browser `localStorage`: `veritas-theme` | Persistent per browser | `"dark"` or `"light"` UI theme selection. |
| **Server Result Cache** | Disk file `.cache/research/cache.json` | 7-day TTL (configurable via `use_cache`) | JSON entries indexed by SHA-256 run configuration hash via `ResearchCache`. |

---

## Installation & Environment Setup

### Prerequisites

- **Python 3.11+** (tested with Python 3.12 locally and Python 3.11 in CI)
- **Node.js 20+** and `npm`

### 1. Clone and Install Backend Dependencies

```bash
git clone https://github.com/Anup171/Veritas-AI.git
cd VeritasAI

python -m venv .venv
# Windows (PowerShell): .\.venv\Scripts\Activate.ps1
# macOS / Linux:       source .venv/bin/activate

pip install -r backend/requirements.txt
```

### 2. Install Frontend Dependencies & Build

```bash
cd frontend
npm install
npm run build
cd ..
```

---

## Configuration & Environment Variables

In the web workspace, users can supply API keys and select models directly in **Settings** (stored in browser `localStorage`). For **CLI runs** or **optional server defaults**, configure environment variables as needed:

### API Credentials (BYOK or Server Env)

| Variable | Provider | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini | Required when `model_provider="gemini"` (default provider) |
| `OPENAI_API_KEY` | OpenAI | Required when `model_provider="openai"` |
| `ANTHROPIC_API_KEY` | Anthropic | Required when `model_provider="anthropic"` |
| `GROQ_API_KEY` | Groq | Required when `model_provider="groq"` |
| `TAVILY_API_KEY` | Tavily Search | Required only when `search_provider="tavily"` (`duckduckgo` requires no key) |

### Model, Execution & Server Options (`backend/src/config.py` & `backend/server.py`)

| Variable | Default | Valid Range / Options |
|---|---|---|
| `MODEL_PROVIDER` | `gemini` | `anthropic`, `openai`, `gemini`, `groq` |
| `MODEL_NAME` | `gemini-3.6-flash` | Any provider-compatible primary model ID |
| `SUMMARIZATION_MODEL` | `gemini-3.5-flash-lite` | Any provider-compatible model ID |
| `REASONING_EFFORT` | unset (`None`) | `low`, `medium`, `high`, `xhigh` (validated per model) |
| `LLM_TEMPERATURE` | unset (`None`) | `0.0` – `2.0` (rejected for models without temperature support) |
| `LLM_MAX_TOKENS` | unset (`None`) | `256` – `128000` |
| `OPENAI_BASE_URL` | unset (`None`) | Optional custom OpenAI-compatible base URL |
| `SEARCH_PROVIDER` | `duckduckgo` | `duckduckgo`, `tavily` |
| `MAX_SEARCH_QUERIES` | `3` | `1` – `15` |
| `MAX_SEARCH_RESULTS_PER_QUERY` | `3` | `1` – `20` |
| `MIN_CREDIBILITY_SCORE` | `40` | `0` – `100` |
| `MAX_REPORT_SECTIONS` | `8` | `1` – `20` |
| `MIN_SECTION_WORDS` | `200` | `50` – `4000` |
| `CITATION_STYLE` | `apa` | `apa`, `mla`, `chicago`, `ieee` |
| `LLM_REQUEST_TIMEOUT` | `60` | `10` – `600` seconds |
| `LLM_MAX_RETRIES` | `2` | `0` – `5` |
| `RESEARCH_TIMEOUT` | `300` | `30` – `3600` seconds |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000` | Comma-separated allowed origins |
| `CORS_ORIGIN_REGEX` | `https://.*\.vercel\.app` | Regex for Vercel preview/production frontends |
| `VITE_API_BASE_URL` | *(empty — same origin)* | Optional backend URL in `frontend/.env` for split deployments |

---

## Running the Application

### Option A: Single-Origin Full-Stack Server (Recommended Locally)

Once `frontend/dist` is built (`cd frontend && npm run build`), Uvicorn serves both the FastAPI API and the compiled React SPA from one port:

```bash
uvicorn backend.server:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000` in your browser, open **Settings**, enter your API key (or keep DuckDuckGo + Gemini/OpenAI/Anthropic/Groq), and submit a research topic.

### Option B: Split Dev Mode (Hot Reload Frontend + FastAPI Backend)

```bash
# Terminal 1 — FastAPI API
uvicorn backend.server:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Vite Dev Server (proxies /api to 127.0.0.1:8000 or uses VITE_API_BASE_URL)
cd frontend
npm run dev
```

### Option C: Command-Line Interface (`backend/cli.py`)

Run headless research directly from the terminal (writes a Markdown preview file into `outputs/`):

```bash
python -m backend.cli "Architectural comparison of sparse attention mechanisms" --output sparse_attention
```

*(If installed via `pip install -e .`, you can also invoke `veritas-cli "Your research topic"`.)*

---

## API Reference

All endpoints live in [`backend/server.py`](backend/server.py):

| Method & Path | Description | Request Body / Params | Response |
|---|---|---|---|
| `GET /api/health` | Service health check returning default provider & model | None | `200 OK` JSON: `{"status": "ok", "provider": "...", "model": "..."}` |
| `GET /api/config` | Public snapshot of server defaults (all keys in `SECRET_FIELDS` stripped) | None | `200 OK` JSON (`model_provider`, `model_name`, `search_provider`, `citation_style`, etc.) |
| `POST /api/research/stream` | Validates BYOK keys & parameters up front, then streams LangGraph execution over SSE | JSON `ResearchRequest` (`topic`, optional `model_provider`, `model_name`, `summarization_model`, `search_provider`, `reasoning_effort`, `temperature`, `max_tokens`, `max_search_queries`, `max_search_results_per_query`, `min_credibility_score`, `max_report_sections`, `min_section_words`, `citation_style`, `use_cache`, and optional BYOK key fields) | `text/event-stream` emitting `data: {"type": "init" \| "progress" \| "error" \| "complete", ...}`; returns `HTTP 400` (`{"code": "configuration_error", "message": "..."}`) on invalid credentials or parameters |
| `POST /api/export` | Renders a completed Markdown report into a downloadable file | JSON `ExportRequest` (`report`, `topic`, `format`: `"md" \| "html" \| "txt"`) | File download response with `Content-Disposition: attachment` |

---

## Testing & Continuous Integration

The automated test suite (`tests/test_architecture.py`) verifies capability resolution, parameter validation (`temperature` / `reasoning_effort` compatibility errors), BYOK secret isolation (`to_public_snapshot`), `CircuitBreaker` transitions, batched `ReportWriter` per-section fallback, FastAPI `/api/config` & `/api/research/stream` SSE lifecycle (with mocked pipeline calls), and SHA-256 cache keying.

Run all checks locally:

```bash
# Backend bytecode check & unit/API tests
.venv/Scripts/python.exe -m compileall -q backend tests
.venv/Scripts/python.exe -m unittest discover -s tests -v

# Frontend TypeScript check & production Vite build
cd frontend
npm run build
```

GitHub Actions (`.github/workflows/ci.yml`) automatically runs both backend Python 3.11 checks and the frontend Node 20 build on pushes and pull requests to `main`.

---

## Deployment

VeritasAI supports split cloud deployment out of the box:

- **Backend on Render ([`render.yaml`](render.yaml)):**
  - Build command: `pip install -r backend/requirements.txt`
  - Start command: `uvicorn backend.server:app --host 0.0.0.0 --port $PORT`
  - Set `CORS_ORIGIN_REGEX=https://.*\.vercel\.app` and leave provider API keys unset (`sync: false`) for stateless BYOK mode (or configure server fallback keys as needed).
- **Frontend on Vercel ([`vercel.json`](vercel.json) & [`.vercelignore`](.vercelignore)):**
  - Build command: `cd frontend && npm install && npm run build`
  - Output directory: `frontend/dist`
  - Set `VITE_API_BASE_URL` to your deployed Render backend URL (see [`frontend/.env.example`](frontend/.env.example)).

---

## Limitations & Future Work

1. **Domain-Heuristic vs. Claim-Level Verification:** `CredibilityScorer` evaluates domain authority, HTTPS status, URL structure, and scholarly path prefixes; it does not yet run Natural Language Inference (NLI) entailment checks comparing generated sentences directly against source passages.
2. **Single-Instance File Cache:** `.cache/research/cache.json` provides zero-setup local caching but does not replicate across multi-worker / horizontally scaled backend replicas; Redis or Postgres backing would be needed for multi-instance cache sharing.
3. **Client-Only Session Persistence:** History and BYOK settings live in browser `localStorage` (`veritas-history-v1`, `veritas-user-settings-v1`), meaning sessions do not roam across devices without user export.
4. **Search Index & Rate-Limit Sensitivity:** Public DuckDuckGo (`ddgs`) searches can be throttled under heavy burst loads compared to API-keyed Tavily retrieval.
5. **Export Formats:** Built-in exports support `.md`, `.html`, and `.txt`; native server-side PDF rendering (e.g., via WeasyPrint or Chromium print-to-PDF) is left as future work.

---

## References & Related Research

- Lewis, P., Perez, E., Piktus, A., et al. (2020). *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks.* NeurIPS 2020. [arXiv:2005.11401](https://arxiv.org/abs/2005.11401)
- Yao, S., Zhao, J., Yu, D., et al. (2023). *ReAct: Synergizing Reasoning and Acting in Language Models.* ICLR 2023. [arXiv:2210.03629](https://arxiv.org/abs/2210.03629)
- Wang, L., Xu, W., Lan, Y., et al. (2023). *Plan-and-Solve Prompting: Improving Zero-Shot Chain-of-Thought Reasoning by Large Language Models.* ACL 2023. [arXiv:2305.04091](https://arxiv.org/abs/2305.04091)
- Shao, Y., Jiang, Y., Kanell, T. A., et al. (2024). *Assisting in Writing Wikipedia-like Articles From Scratch with Large Language Models (STORM).* NAACL 2024. [arXiv:2402.14207](https://arxiv.org/abs/2402.14207)
- Asai, A., Wu, Z., Wang, Y., Sil, A., & Hajishirzi, H. (2024). *Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection.* ICLR 2024. [arXiv:2310.11511](https://arxiv.org/abs/2310.11511)
- LangChain AI. *LangGraph: Stateful, Multi-Actor Applications with LLMs.* [https://langchain-ai.github.io/langgraph/](https://langchain-ai.github.io/langgraph/)
