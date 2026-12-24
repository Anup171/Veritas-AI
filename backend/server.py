"""Stateless, concurrent FastAPI backend for VeritasAI."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from datetime import datetime
import json
import logging
import os
from pathlib import Path
import traceback
from typing import Any, Dict, List, Literal, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.src.callbacks import ProgressEmitter, ProgressUpdate, ResearchStage
from backend.src.config import ResearchConfig, load_default_config
from backend.src.exceptions import ConfigurationError, DeepResearchError
from backend.src.graph import build_run_cache_key, create_research_graph
from backend.src.providers import validate_run_config
from backend.src.state import ResearchState
from backend.src.utils.cache import ResearchCache
from backend.src.utils.exports import ReportExporter

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
SECRET_FIELDS = frozenset({
    "anthropic_api_key",
    "google_api_key",
    "openai_api_key",
    "groq_api_key",
    "tavily_api_key",
})

app = FastAPI(title="VeritasAI API", version="1.0.0")

_extra_origins = [
    o.strip().rstrip("/") for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
]
_allow_all = "*" in _extra_origins
_default_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_all else [*_default_origins, *_extra_origins],
    allow_origin_regex=None if _allow_all else (os.getenv("CORS_ORIGIN_REGEX", r"https://.*\.vercel\.app").strip() or None),
    allow_credentials=not _allow_all,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ResearchRequest(BaseModel):
    """Per-request research configuration overrides validated through ResearchConfig."""

    topic: str = Field(..., min_length=2, max_length=1000)
    use_cache: bool = True

    model_provider: Optional[str] = None
    model_name: Optional[str] = None
    summarization_model: Optional[str] = None
    reasoning_effort: Optional[str] = None
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    openai_base_url: Optional[str] = None

    search_provider: Optional[str] = None
    max_search_queries: Optional[int] = None
    max_search_results_per_query: Optional[int] = None
    min_credibility_score: Optional[int] = None
    max_report_sections: Optional[int] = None
    min_section_words: Optional[int] = None
    citation_style: Optional[str] = None

    llm_request_timeout: Optional[float] = None
    llm_max_retries: Optional[int] = None
    research_timeout: Optional[float] = None

    anthropic_api_key: Optional[str] = None
    google_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    groq_api_key: Optional[str] = None
    tavily_api_key: Optional[str] = None


class ExportRequest(BaseModel):
    content: str = Field(..., min_length=1)
    format: Literal["markdown", "md", "html", "txt"] = "markdown"
    title: Optional[str] = "veritas-report"


def _serialize(item: Any) -> Any:
    if hasattr(item, "model_dump"):
        return item.model_dump()
    if isinstance(item, dict):
        return {k: _serialize(v) for k, v in item.items()}
    if isinstance(item, list):
        return [_serialize(v) for v in item]
    return item


def _build_request_config(request: ResearchRequest, base_cfg: Optional[ResearchConfig] = None) -> ResearchConfig:
    """Create an isolated ResearchConfig for a single HTTP request (BYOK for secrets)."""
    defaults = base_cfg or load_default_config()
    overrides = request.model_dump(exclude={"topic", "use_cache"}, exclude_none=True)
    # Enforce per-request secrets: web clients must supply their own API keys.
    for secret_name in SECRET_FIELDS:
        raw_secret = getattr(request, secret_name)
        overrides[secret_name] = raw_secret.strip() if isinstance(raw_secret, str) else ""
    return defaults.with_overrides(overrides)


def _build_completion_payload(
    topic: str,
    final_state: Dict[str, Any],
    elapsed_seconds: float,
    from_cache: bool = False,
) -> Dict[str, Any]:
    search_results = [_serialize(r) for r in final_state.get("search_results", [])]
    credibility_scores = [_serialize(s) for s in final_state.get("credibility_scores", [])]
    report_sections = [_serialize(s) for s in final_state.get("report_sections", [])]
    key_findings = list(final_state.get("key_findings", []))
    plan = _serialize(final_state.get("plan"))

    unique_urls = {r.get("url") for r in search_results if isinstance(r, dict) and r.get("url")}
    high_cred = sum(1 for s in credibility_scores if s.get("level") == "high")
    medium_cred = sum(1 for s in credibility_scores if s.get("level") == "medium")
    low_cred = sum(1 for s in credibility_scores if s.get("level") == "low")
    total_in = int(final_state.get("total_input_tokens", 0) or 0)
    total_out = int(final_state.get("total_output_tokens", 0) or 0)

    sources: List[Dict[str, Any]] = []
    for idx, src in enumerate(search_results):
        if not isinstance(src, dict):
            continue
        cred = credibility_scores[idx] if idx < len(credibility_scores) else {}
        sources.append({
            "index": idx + 1,
            "title": src.get("title") or "Untitled Source",
            "url": src.get("url") or "",
            "query": src.get("query") or "",
            "snippet": src.get("snippet") or "",
            "score": cred.get("score"),
            "level": cred.get("level", "unknown"),
            "domain": cred.get("domain", ""),
        })

    return {
        "type": "complete",
        "topic": topic,
        "from_cache": from_cache,
        "report": final_state.get("final_report") or "",
        "plan": plan,
        "report_sections": report_sections,
        "key_findings": key_findings,
        "sources": sources,
        "metrics": {
            "total_sources": len(unique_urls) or len(sources),
            "high_credibility": high_cred,
            "medium_credibility": medium_cred,
            "low_credibility": low_cred,
            "findings_count": len(key_findings),
            "sections_count": len(report_sections),
            "elapsed_seconds": round(elapsed_seconds, 1),
            "llm_calls": int(final_state.get("llm_calls", 0) or 0),
            "total_input_tokens": total_in,
            "total_output_tokens": total_out,
            "total_tokens": total_in + total_out,
        },
    }


def _sse_event(payload: Dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, default=str)}\n\n"


@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    cfg = load_default_config()
    return {
        "status": "ok",
        "provider": cfg.model_provider,
        "model": cfg.model_name,
    }


@app.get("/api/config")
async def get_config() -> Dict[str, Any]:
    return load_default_config().to_public_snapshot()


@app.post("/api/export")
async def export_on_demand(payload: ExportRequest) -> Response:
    fmt = "markdown" if payload.format in ("markdown", "md") else payload.format
    safe_title = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in (payload.title or "report"))
    safe_title = safe_title[:40].strip("_") or "veritas_report"

    rendered = ReportExporter().render(payload.content, format=fmt)
    ext = "html" if fmt == "html" else "txt" if fmt == "txt" else "md"
    mime = {
        "md": "text/markdown; charset=utf-8",
        "html": "text/html; charset=utf-8",
        "txt": "text/plain; charset=utf-8",
    }[ext]
    return Response(
        content=rendered,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="{safe_title}.{ext}"'},
    )


@app.post("/api/research/stream")
async def stream_research(http_request: Request, request: ResearchRequest) -> StreamingResponse:
    topic = request.topic.strip()
    if not topic:
        raise HTTPException(status_code=400, detail="Research topic cannot be empty.")

    try:
        run_cfg = _build_request_config(request)
        validate_run_config(run_cfg)
    except ConfigurationError as exc:
        raise HTTPException(
            status_code=400,
            detail={"code": exc.error_code, "message": str(exc)},
        ) from exc

    async def event_generator():
        started_at = datetime.now()
        queue: asyncio.Queue[Optional[Dict[str, Any]]] = asyncio.Queue()

        async def on_progress(update: ProgressUpdate) -> None:
            await queue.put(update.to_sse_dict())

        emitter = ProgressEmitter(listener=on_progress)
        task: Optional[asyncio.Task[Dict[str, Any]]] = None

        try:
            yield _sse_event({
                "type": "init",
                "topic": topic,
                "started_at": started_at.isoformat(),
                "config": run_cfg.to_public_snapshot(),
            })

            cache = ResearchCache()
            cache_key = build_run_cache_key(topic, run_cfg)
            if request.use_cache:
                cached = cache.get(cache_key)
                if cached and cached.get("final_report"):
                    yield _sse_event({
                        "type": "progress",
                        "stage": ResearchStage.COMPLETE.value,
                        "message": "Loaded from 7-day research cache",
                        "details": f"Topic: {topic}",
                        "progress_pct": 100,
                        "timestamp": datetime.now().isoformat(),
                    })
                    elapsed = (datetime.now() - started_at).total_seconds()
                    yield _sse_event(_build_completion_payload(topic, cached, elapsed, from_cache=True))
                    return

            async def run_graph() -> Dict[str, Any]:
                timeout_s = float(run_cfg.research_timeout)
                try:
                    graph = create_research_graph(run_cfg, emitter=emitter)
                    return await asyncio.wait_for(
                        graph.ainvoke(ResearchState(research_topic=topic)),
                        timeout=timeout_s,
                    )
                except asyncio.TimeoutError:
                    return {
                        "error": (
                            f"Research timed out after {int(timeout_s)}s. "
                            "Try reducing report sections or increasing research_timeout."
                        ),
                        "error_code": "timeout_error",
                    }

            task = asyncio.create_task(run_graph())
            idle_ticks = 0

            while not task.done():
                if await http_request.is_disconnected():
                    task.cancel()
                    return
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=5.0)
                    idle_ticks = 0
                    if item is not None:
                        yield _sse_event(item)
                except asyncio.TimeoutError:
                    idle_ticks += 1
                    if idle_ticks >= 3:
                        idle_ticks = 0
                        yield ": keepalive\n\n"

            while not queue.empty():
                item = queue.get_nowait()
                if item is not None:
                    yield _sse_event(item)

            final_state = await task
            if final_state.get("error"):
                yield _sse_event({
                    "type": "error",
                    "code": final_state.get("error_code", "research_error"),
                    "message": str(final_state["error"]),
                })
                return

            report = final_state.get("final_report")
            if not report:
                yield _sse_event({
                    "type": "error",
                    "code": "report_generation_error",
                    "message": "Research completed without generating a final report.",
                })
                return

            if request.use_cache:
                cache.set(cache_key, _serialize(final_state))

            elapsed = (datetime.now() - started_at).total_seconds()
            unique_urls = {
                getattr(r, "url", None) if not isinstance(r, dict) else r.get("url")
                for r in final_state.get("search_results", [])
            }
            unique_urls.discard(None)

            yield _sse_event({
                "type": "progress",
                "stage": ResearchStage.COMPLETE.value,
                "message": "Research complete",
                "details": f"{len(unique_urls)} sources analyzed",
                "progress_pct": 100,
                "timestamp": datetime.now().isoformat(),
            })
            yield _sse_event(_build_completion_payload(topic, final_state, elapsed))
        except DeepResearchError as exc:
            yield _sse_event({
                "type": "error",
                "code": exc.error_code,
                "message": str(exc),
            })
        except Exception as exc:
            logger.error("Unhandled research stream error: %s\n%s", exc, traceback.format_exc())
            yield _sse_event({
                "type": "error",
                "code": "internal_error",
                "message": str(exc),
            })
        finally:
            if task is not None and not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError, Exception):
                    await task

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    if FRONTEND_DIST_DIR.exists():
        requested = (FRONTEND_DIST_DIR / full_path).resolve()
        dist_root = FRONTEND_DIST_DIR.resolve()
        if full_path and requested.is_file() and dist_root in requested.parents:
            return FileResponse(requested)
        index_file = FRONTEND_DIST_DIR / "index.html"
        if index_file.exists():
            return FileResponse(index_file)

    return JSONResponse(
        status_code=200,
        content={"service": "VeritasAI API", "status": "ok", "health": "/api/health"},
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.server:app", host="0.0.0.0", port=8000, reload=False)
