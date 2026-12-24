"""Research session history persistence."""

from datetime import datetime
import json
import logging
from pathlib import Path
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


class ResearchHistory:
    """Persist recent research sessions to disk."""

    def __init__(self, history_file: Path = Path(".cache/research_history.json")):
        self.history_file = history_file
        self.history_file.parent.mkdir(parents=True, exist_ok=True)
        self._history: List[Dict] = self._load_history()

    def _load_history(self) -> List[Dict]:
        if not self.history_file.exists():
            return []
        try:
            with open(self.history_file, "r", encoding="utf-8") as fh:
                return json.load(fh)
        except Exception as exc:
            logger.warning("Failed to load history: %s", exc)
            return []

    def _save_history(self) -> None:
        try:
            with open(self.history_file, "w", encoding="utf-8") as fh:
                json.dump(self._history, fh, indent=2, default=str)
        except Exception as exc:
            logger.warning("Failed to save history: %s", exc)

    def add_research(
        self,
        topic: str,
        output_file: Optional[Path] = None,
        metadata: Optional[Dict] = None,
    ) -> None:
        entry = {
            "topic": topic,
            "timestamp": datetime.now().isoformat(),
            "output_file": str(output_file) if output_file else None,
            "metadata": metadata or {},
        }
        self._history.insert(0, entry)
        self._history = self._history[:100]
        self._save_history()

    def get_recent(self, limit: int = 10) -> List[Dict]:
        return self._history[:limit]

    def clear_history(self) -> None:
        self._history = []
        self._save_history()
