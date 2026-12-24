"""Caching layer for research results keyed by full non-secret run configuration."""

from datetime import datetime, timedelta
import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


def build_cache_key(topic: str, params: Optional[Dict[str, Any]] = None) -> str:
    """Build a deterministic canonical string from topic and run parameters."""
    payload = {
        "topic": topic.strip().lower(),
        "params": params or {},
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)


class ResearchCache:
    """File-based 7-day cache for research workflow outputs."""

    def __init__(self, cache_dir: Path = Path(".cache/research"), ttl_days: int = 7) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.cache_file = self.cache_dir / "cache.json"
        self.ttl = timedelta(days=ttl_days)
        self._cache: Dict[str, Dict[str, Any]] = self._load_cache()

    def _load_cache(self) -> Dict[str, Dict[str, Any]]:
        if not self.cache_file.exists():
            return {}
        try:
            raw = json.loads(self.cache_file.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Failed to load cache from %s: %s", self.cache_file, exc)
            return {}

        now = datetime.now()
        valid: Dict[str, Dict[str, Any]] = {}
        for key, entry in raw.items():
            try:
                cached_at = datetime.fromisoformat(entry.get("timestamp", ""))
            except ValueError:
                continue
            if (now - cached_at) < self.ttl:
                valid[key] = entry
        return valid

    def _save_cache(self) -> None:
        try:
            self.cache_file.write_text(
                json.dumps(self._cache, indent=2, default=str),
                encoding="utf-8",
            )
        except Exception as exc:
            logger.warning("Failed to save cache to %s: %s", self.cache_file, exc)

    @staticmethod
    def _hash_key(key: str) -> str:
        return hashlib.sha256(key.encode("utf-8")).hexdigest()

    def get(self, key: str) -> Optional[Dict[str, Any]]:
        hashed = self._hash_key(key)
        entry = self._cache.get(hashed)
        if not entry:
            return None
        try:
            cached_at = datetime.fromisoformat(entry.get("timestamp", ""))
        except ValueError:
            self._cache.pop(hashed, None)
            return None
        if (datetime.now() - cached_at) >= self.ttl:
            self._cache.pop(hashed, None)
            return None
        return entry.get("data")

    def set(self, key: str, data: Dict[str, Any]) -> None:
        hashed = self._hash_key(key)
        self._cache[hashed] = {
            "key": key,
            "data": data,
            "timestamp": datetime.now().isoformat(),
        }
        self._save_cache()

    def clear(self) -> None:
        self._cache = {}
        self._save_cache()
