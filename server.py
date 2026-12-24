"""FastAPI backend for VeritasAI Deep Research Web UI."""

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

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.callbacks import ProgressUpdate, ResearchStage, progress_callback
from src.config import config
from src.graph import create_research_graph
from src.state import ResearchState
from src.utils.cache import ResearchCache
from src.utils.exports import ReportExporter
from src.utils.history import ResearchHistory
from src.utils.web_utils import refresh_search_tools

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

OUTPUTS_DIR = Path("outputs")
FRONTEND_DIST_DIR = Path("frontend/dist")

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

# Serialize runs because progress_callback and config are process-level singletons.
_research_lock = asyncio.Lock()


class ConfigUpdateRequest(BaseModel):
    model_provider: Optional[Literal["anthropic", "openai", "gemini", "groq", "ollama", "llamacpp"]] = None
    model_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    summarization_model: Optional[str] = Field(default=None, min_length=1, max_length=200)
    reasoning_effort: Optional[Literal["low", "medium", "high", "xhigh"]] = None
    search_provider: Optional[Literal["duckduckgo", "tavily"]] = None
    max_search_queries: Optional[int] = Field(default=None, ge=1, le=10)
    max_search_results_per_query: Optional[int] = Field(default=None, ge=1, le=15)
    min_credibility_score: Optional[int] = Field(default=None, ge=0, le=100)
    max_report_sections: Optional[int] = Field(default=None, ge=1, le=15)
    citation_style: Optional[Literal["apa", "mla", "chicago", "ieee"]] = None
    ollama_base_url: Optional[str] = None
    llamacpp_base_url: Optional[str] = None
    openai_base_url: Optional[str] = None
    anthropic_api_key: Optional[str] = None
    google_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    groq_api_key: Optional[str] = None
    tavily_api_key: Optional[str] = None


class ResearchRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=1000)
    max_search_queries: Optional[int] = Field(default=None, ge=1, le=10)
    max_search_results_per_query: Optional[int] = Field(default=None, ge=1, le=15)
    max_report_sections: Optional[int] = Field(default=None, ge=1, le=15)
    min_credibility_score: Optional[int] = Field(default=None, ge=0, le=100)
    citation_style: Optional[Literal["apa", "mla", "chicago", "ieee"]] = None
    use_cache: bool = True
    model_provider: Optional[Literal["anthropic", "openai", "gemini", "groq", "ollama", "llamacpp"]] = None
    model_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    summarization_model: Optional[str] = Field(default=None, min_length=1, max_length=200)
    reasoning_effort: Optional[Literal["low", "medium", "high", "xhigh"]] = None
    search_provider: Optional[Literal["duckduckgo", "tavily"]] = None
    ollama_base_url: Optional[str] = None
    llamacpp_base_url: Optional[str] = None
    openai_base_url: Optional[str] = None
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


def _safe_config_snapshot() -> Dict[str, Any]:
    return {
        "model_provider": config.model_provider,
        "model_name": config.model_name,
        "summarization_model": config.summarization_model,
        "reasoning_effort": config.reasoning_effort,
        "search_provider": config.search_provider,
        "max_search_queries": config.max_search_queries,
        "max_search_results_per_query": config.max_search_results_per_query,
        "min_credibility_score": config.min_credibility_score,
        "max_report_sections": config.max_report_sections,
        "citation_style": config.citation_style,
        "ollama_base_url": config.ollama_base_url,
        "llamacpp_base_url": config.llamacpp_base_url,
        "openai_base_url": config.openai_base_url,
        "has_anthropic_api_key": bool(config.anthropic_api_key),
        "has_google_api_key": bool(config.google_api_key),
        "has_openai_api_key": bool(config.openai_api_key),
        "has_groq_api_key": bool(config.groq_api_key),
        "has_tavily_api_key": bool(config.tavily_api_key),
    }


def _resolve_output_path(filename: str) -> Path:
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    outputs_root = OUTPUTS_DIR.resolve()
    candidate = (outputs_root / Path(filename).name).resolve()
    if candidate.parent != outputs_root:
        raise HTTPException(status_code=400, detail="Invalid file path")
    return candidate


def _save_report_markdown(topic: str, report: str) -> str:
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe = "".join(c if c.isalnum() or c in (" ", "-", "_") else "_" for c in topic)
    safe = (safe[:36].strip() or "research_report").replace(" ", "_")
    filename = f"{safe}_{timestamp}.md"
    (OUTPUTS_DIR / filename).write_text(report, encoding="utf-8")
    return filename


def _build_completion_payload(
    topic: str,
    final_state: Dict[str, Any],
    elapsed_seconds: float,
    md_filename: str,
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
        "files": {"md_filename": md_filename},
    }


def _sse_event(payload: Dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, default=str)}\n\n"


@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "busy": _research_lock.locked(),
        "provider": config.model_provider,
        "model": config.model_name,
    }


@app.get("/api/config")
async def get_config() -> Dict[str, Any]:
    return _safe_config_snapshot()


@app.post("/api/config")
async def update_config(payload: ConfigUpdateRequest) -> Dict[str, Any]:
    if _research_lock.locked():
        raise HTTPException(
            status_code=409,
            detail="Cannot update configuration while a research run is in progress.",
        )
    secret_fields = {"anthropic_api_key", "google_api_key", "openai_api_key", "groq_api_key", "tavily_api_key"}
    for field_name, value in payload.model_dump(exclude_none=True).items():
        if field_name in secret_fields and isinstance(value, str) and not value.strip():
            continue
        setattr(config, field_name, value.strip() if isinstance(value, str) else value)
    refresh_search_tools()
    return _safe_config_snapshot()


@app.get("/api/history")
async def get_history(limit: int = Query(default=25, ge=1, le=100)) -> Dict[str, Any]:
    items = []
    for entry in ResearchHistory().get_recent(limit=limit):
        output_file = entry.get("output_file")
        filename = Path(output_file).name if output_file else None
        items.append({
            "topic": entry.get("topic", "Untitled"),
            "timestamp": entry.get("timestamp"),
            "filename": filename,
            "available": bool(filename and (OUTPUTS_DIR / filename).exists()),
            "metadata": entry.get("metadata", {}),
        })
    return {"items": items}


@app.get("/api/history/report")
async def get_history_report(file: str = Query(..., min_length=1)) -> Dict[str, Any]:
    target = _resolve_output_path(file)
    if not target.exists():
        raise HTTPException(status_code=404, detail="Saved report file not found.")
    return {"filename": target.name, "content": target.read_text(encoding="utf-8")}


@app.delete("/api/history")
async def clear_history() -> Dict[str, str]:
    ResearchHistory().clear_history()
    return {"status": "cleared"}


@app.post("/api/export")
async def export_on_demand(payload: ExportRequest) -> Response:
    fmt = "markdown" if payload.format in ("markdown", "md") else payload.format
    safe_title = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in (payload.title or "report"))
    safe_title = safe_title[:40].strip("_") or "veritas_report"

    if fmt == "markdown":
        return Response(
            content=payload.content,
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_title}.md"'},
        )

    exporter = ReportExporter()
    tmp_dir = OUTPUTS_DIR / ".tmp_exports"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_base = tmp_dir / f"{safe_title}_{datetime.now().strftime('%H%M%S%f')}"
    generated = exporter.export(payload.content, tmp_base, format=fmt)
    try:
        rendered = generated.read_text(encoding="utf-8")
    finally:
        with suppress(OSError):
            generated.unlink()

    ext = "html" if fmt == "html" else "txt"
    mime = "text/html; charset=utf-8" if fmt == "html" else "text/plain; charset=utf-8"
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
    if _research_lock.locked():
        raise HTTPException(
            status_code=409,
            detail="Another research task is currently running. Please wait for it to finish.",
        )

    async def event_generator():
        async with _research_lock:
            started_at = datetime.now()
            override_fields = (
                "max_search_queries",
                "max_search_results_per_query",
                "max_report_sections",
                "min_credibility_score",
                "citation_style",
                "model_provider",
                "model_name",
                "summarization_model",
                "reasoning_effort",
                "search_provider",
                "ollama_base_url",
                "llamacpp_base_url",
                "openai_base_url",
                "anthropic_api_key",
                "google_api_key",
                "openai_api_key",
                "groq_api_key",
                "tavily_api_key",
            )
            secret_fields = {"anthropic_api_key", "google_api_key", "openai_api_key", "groq_api_key", "tavily_api_key"}
            previous = {name: getattr(config, name) for name in override_fields}
            applied_override = False
            for name in override_fields:
                val = getattr(request, name)
                if val is None:
                    continue
                if name in secret_fields and isinstance(val, str) and not val.strip():
                    continue
                setattr(config, name, val.strip() if isinstance(val, str) else val)
                applied_override = True
            if applied_override:
                refresh_search_tools()

            queue: asyncio.Queue[Optional[Dict[str, Any]]] = asyncio.Queue()
            task: Optional[asyncio.Task[Dict[str, Any]]] = None

            async def on_progress(update: ProgressUpdate) -> None:
                await queue.put({
                    "type": "progress",
                    "stage": update.stage.value,
                    "message": update.message,
                    "details": update.details,
                    "progress_pct": update.progress_pct,
                    "metadata": update.metadata,
                    "timestamp": update.timestamp.isoformat(),
                })

            try:
                yield _sse_event({
                    "type": "init",
                    "topic": topic,
                    "started_at": started_at.isoformat(),
                    "config": _safe_config_snapshot(),
                })

                try:
                    await asyncio.to_thread(config.validate_config)
                except ValueError as exc:
                    yield _sse_event({"type": "error", "message": str(exc)})
                    return

                cache = ResearchCache()
                cache_key = (
                    f"{topic}::p={config.model_provider}::m={config.model_name}"
                    f"::q={config.max_search_queries}"
                    f"::r={config.max_search_results_per_query}"
                    f"::s={config.max_report_sections}"
                    f"::c={config.min_credibility_score}"
                    f"::cite={config.citation_style}"
                    f"::sp={config.search_provider}"
                )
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
                        md_file = _save_report_markdown(topic, cached["final_report"])
                        elapsed = (datetime.now() - started_at).total_seconds()
                        yield _sse_event(
                            _build_completion_payload(topic, cached, elapsed, md_file, from_cache=True)
                        )
                        return

                progress_callback.register_async(on_progress)

                async def run_graph() -> Dict[str, Any]:
                    timeout_s = max(float(config.research_timeout), 60.0)
                    try:
                        return await asyncio.wait_for(
                            create_research_graph().ainvoke(ResearchState(research_topic=topic)),
                            timeout=timeout_s,
                        )
                    except asyncio.TimeoutError:
                        return {
                            "error": (
                                f"Research timed out after {int(timeout_s)}s. "
                                "Try reducing report sections or switching to a faster model."
                            )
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
                    yield _sse_event({"type": "error", "message": str(final_state["error"])})
                    return

                report = final_state.get("final_report")
                if not report:
                    yield _sse_event({
                        "type": "error",
                        "message": "Research completed without generating a final report.",
                    })
                    return

                if request.use_cache:
                    cache.set(cache_key, _serialize(final_state))

                md_file = _save_report_markdown(topic, report)
                elapsed = (datetime.now() - started_at).total_seconds()
                unique_urls = {
                    getattr(r, "url", None) if not isinstance(r, dict) else r.get("url")
                    for r in final_state.get("search_results", [])
                }
                unique_urls.discard(None)

                ResearchHistory().add_research(
                    topic=topic,
                    output_file=OUTPUTS_DIR / md_file,
                    metadata={
                        "sources": len(unique_urls),
                        "sections": len(final_state.get("report_sections", [])),
                        "findings": len(final_state.get("key_findings", [])),
                        "elapsed_seconds": round(elapsed, 1),
                        "total_tokens": int(final_state.get("total_input_tokens", 0) or 0)
                        + int(final_state.get("total_output_tokens", 0) or 0),
                    },
                )

                yield _sse_event({
                    "type": "progress",
                    "stage": ResearchStage.COMPLETE.value,
                    "message": "Research complete",
                    "details": f"{len(unique_urls)} sources analyzed",
                    "progress_pct": 100,
                    "timestamp": datetime.now().isoformat(),
                })
                yield _sse_event(_build_completion_payload(topic, final_state, elapsed, md_file))
            except Exception as exc:
                logger.error("Research stream error: %s\n%s", exc, traceback.format_exc())
                yield _sse_event({"type": "error", "message": str(exc)})
            finally:
                if task is not None and not task.done():
                    task.cancel()
                    with suppress(asyncio.CancelledError, Exception):
                        await task
                progress_callback.unregister(on_progress)
                if applied_override:
                    for name, prev in previous.items():
                        setattr(config, name, prev)
                    refresh_search_tools()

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

    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=False)
