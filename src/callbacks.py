"""Per-run async progress emitter for streaming research workflow updates."""

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
import logging
from typing import Any, Awaitable, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


class ResearchStage(Enum):
    """Research workflow stages."""

    INITIALIZING = "initializing"
    PLANNING = "planning"
    SEARCHING = "searching"
    EXTRACTING = "extracting"
    SYNTHESIZING = "synthesizing"
    WRITING = "writing"
    COMPLETE = "complete"
    ERROR = "error"


@dataclass(frozen=True)
class ProgressUpdate:
    """A single immutable progress update event."""

    stage: ResearchStage
    message: str
    details: Optional[str] = None
    progress_pct: Optional[float] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
    timestamp: datetime = field(default_factory=datetime.now)

    def to_sse_dict(self) -> Dict[str, Any]:
        return {
            "type": "progress",
            "stage": self.stage.value,
            "message": self.message,
            "details": self.details,
            "progress_pct": self.progress_pct,
            "metadata": self.metadata,
            "timestamp": self.timestamp.isoformat(),
        }


ProgressListener = Callable[[ProgressUpdate], Awaitable[None]]


class ProgressEmitter:
    """Isolated per-run progress event emitter with no shared global mutable state."""

    def __init__(self, listener: Optional[ProgressListener] = None) -> None:
        self._listeners: List[ProgressListener] = [listener] if listener is not None else []

    async def emit(
        self,
        stage: ResearchStage,
        message: str,
        details: Optional[str] = None,
        progress_pct: Optional[float] = None,
        **metadata: Any,
    ) -> None:
        update = ProgressUpdate(
            stage=stage,
            message=message,
            details=details,
            progress_pct=progress_pct,
            metadata=metadata,
        )
        logger.info(
            "[%s] %s%s",
            update.stage.value,
            update.message,
            f" - {update.details}" if update.details else "",
        )
        for listener in list(self._listeners):
            try:
                await listener(update)
            except Exception as exc:
                logger.error("Error in progress listener: %s", exc)

    async def planning_start(self, topic: str) -> None:
        await self.emit(ResearchStage.PLANNING, "Creating research plan", f"Topic: {topic}", 5)

    async def planning_complete(self, num_queries: int, num_sections: int) -> None:
        await self.emit(
            ResearchStage.PLANNING,
            "Research plan created",
            f"{num_queries} search queries, {num_sections} report sections planned",
            15,
        )

    async def search_start(self, query: str, query_num: int, total_queries: int) -> None:
        progress = 15 + (query_num / max(total_queries, 1)) * 35
        preview = f"Query: {query[:60]}..." if len(query) > 60 else f"Query: {query}"
        await self.emit(
            ResearchStage.SEARCHING,
            f"Searching ({query_num}/{total_queries})",
            preview,
            progress,
        )

    async def extraction_complete(self, num_extracted: int, total_chars: int) -> None:
        await self.emit(
            ResearchStage.EXTRACTING,
            "Content extraction complete",
            f"{num_extracted} pages, {total_chars:,} characters extracted",
            65,
        )

    async def synthesis_start(self, num_sources: int) -> None:
        await self.emit(
            ResearchStage.SYNTHESIZING,
            "Analyzing sources",
            f"Synthesizing {num_sources} sources into key findings",
            68,
        )

    async def synthesis_complete(self, num_findings: int) -> None:
        await self.emit(
            ResearchStage.SYNTHESIZING,
            "Synthesis complete",
            f"Extracted {num_findings} key findings",
            78,
        )

    async def writing_start(self, num_sections: int) -> None:
        await self.emit(
            ResearchStage.WRITING,
            "Writing report",
            f"Generating {num_sections} sections",
            80,
        )

    async def writing_section(self, section_title: str, section_num: int, total_sections: int) -> None:
        progress = 80 + (section_num / max(total_sections, 1)) * 18
        preview = (
            f"Section: {section_title[:50]}..."
            if len(section_title) > 50
            else f"Section: {section_title}"
        )
        await self.emit(
            ResearchStage.WRITING,
            f"Writing section ({section_num}/{total_sections})",
            preview,
            progress,
        )

    async def writing_complete(self, report_length: int) -> None:
        await self.emit(
            ResearchStage.WRITING,
            "Report writing complete",
            f"Generated {report_length:,} character report",
            98,
        )

    async def error(self, error_message: str) -> None:
        await self.emit(ResearchStage.ERROR, "Error occurred", error_message, None)
