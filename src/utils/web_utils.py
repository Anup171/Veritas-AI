"""Async web search, content extraction, and runtime search-tool management."""

from abc import ABC, abstractmethod
import asyncio
from dataclasses import dataclass, field
from enum import Enum
import logging
import re
import time
from typing import List, Optional
from urllib.parse import urlparse

from bs4 import BeautifulSoup
from ddgs import DDGS
import httpx
from tavily import AsyncTavilyClient

from src.config import config
from src.exceptions import (
    CircuitOpenError,
    ContentExtractionError,
    RateLimitError,
    SearchError,
)
from src.state import SearchResult

logger = logging.getLogger(__name__)


class CircuitState(Enum):
    CLOSED = "closed"
    OPEN = "open"
    HALF_OPEN = "half_open"


@dataclass
class CircuitBreaker:
    """Circuit breaker for external search/extraction providers."""

    name: str
    failure_threshold: int = 5
    reset_timeout: float = 30.0
    half_open_max_calls: int = 1

    _failures: int = field(default=0, init=False)
    _successes: int = field(default=0, init=False)
    _state: CircuitState = field(default=CircuitState.CLOSED, init=False)
    _last_failure_time: Optional[float] = field(default=None, init=False)
    _half_open_calls: int = field(default=0, init=False)

    @property
    def state(self) -> CircuitState:
        if (
            self._state == CircuitState.OPEN
            and self._last_failure_time
            and (time.time() - self._last_failure_time) >= self.reset_timeout
        ):
            self._state = CircuitState.HALF_OPEN
            self._half_open_calls = 0
        return self._state

    def can_execute(self) -> bool:
        state = self.state
        if state == CircuitState.CLOSED:
            return True
        if state == CircuitState.HALF_OPEN:
            return self._half_open_calls < self.half_open_max_calls
        return False

    def record_success(self) -> None:
        if self._state == CircuitState.HALF_OPEN:
            self._successes += 1
            if self._successes >= self.half_open_max_calls:
                self._state = CircuitState.CLOSED
                self._failures = 0
                self._successes = 0
        else:
            self._failures = 0

    def record_failure(self) -> None:
        self._failures += 1
        self._last_failure_time = time.time()
        if self._state == CircuitState.HALF_OPEN or self._failures >= self.failure_threshold:
            self._state = CircuitState.OPEN

    def get_retry_after(self) -> float:
        if self._last_failure_time:
            return max(0.0, self.reset_timeout - (time.time() - self._last_failure_time))
        return self.reset_timeout


class HTTPClientManager:
    """Shared async httpx client with connection pooling."""

    _instance: Optional["HTTPClientManager"] = None

    def __init__(self) -> None:
        self._client: Optional[httpx.AsyncClient] = None
        self._lock = asyncio.Lock()

    @classmethod
    def get_instance(cls) -> "HTTPClientManager":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    async def get_client(self) -> httpx.AsyncClient:
        async with self._lock:
            if self._client is None or self._client.is_closed:
                self._client = httpx.AsyncClient(
                    limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
                    timeout=httpx.Timeout(15.0, connect=5.0),
                    follow_redirects=True,
                    http2=True,
                    headers={
                        "User-Agent": (
                            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                        ),
                        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    },
                )
            return self._client


BLOCKED_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"}


def is_valid_url(url: str) -> bool:
    """Check if a URL uses HTTP(S) and does not point to a local/loopback host."""
    try:
        parsed = urlparse(url)
        return (
            bool(parsed.scheme and parsed.netloc)
            and parsed.scheme.lower() in {"http", "https"}
            and (parsed.hostname or "").lower() not in BLOCKED_HOSTS
        )
    except Exception:
        return False


class SearchProvider(ABC):
    """Abstract base class for web search providers."""

    @abstractmethod
    async def search(self, query: str, max_results: Optional[int] = None) -> List[SearchResult]:
        pass

    @property
    @abstractmethod
    def name(self) -> str:
        pass


class DuckDuckGoProvider(SearchProvider):
    """DuckDuckGo search provider with basic pacing and circuit breaker."""

    def __init__(self, max_results: int = 5):
        self.max_results = max_results
        self.last_search_time = 0.0
        self.min_delay = 2.0
        self.circuit_breaker = CircuitBreaker("duckduckgo", failure_threshold=3, reset_timeout=60.0)

    @property
    def name(self) -> str:
        return "duckduckgo"

    async def search(self, query: str, max_results: Optional[int] = None) -> List[SearchResult]:
        if not self.circuit_breaker.can_execute():
            raise CircuitOpenError("duckduckgo", self.circuit_breaker.get_retry_after())

        results_count = max_results or self.max_results
        try:
            elapsed = time.time() - self.last_search_time
            if elapsed < self.min_delay:
                await asyncio.sleep(self.min_delay - elapsed)

            results = await self._execute_search(query, results_count)
            self.last_search_time = time.time()
            self.circuit_breaker.record_success()
            return results
        except CircuitOpenError:
            raise
        except Exception as exc:
            self.circuit_breaker.record_failure()
            self.last_search_time = time.time()
            err = str(exc).lower()
            if "ratelimit" in err or "202" in err:
                raise RateLimitError(f"DuckDuckGo rate limit: {exc}", retry_after=60, service="duckduckgo")
            raise SearchError(f"Search failed for '{query}'", details=str(exc))

    async def _execute_search(self, query: str, max_results: int) -> List[SearchResult]:
        for attempt in range(3):
            try:
                return await asyncio.wait_for(
                    asyncio.to_thread(self._sync_search, query, max_results),
                    timeout=25.0,
                )
            except Exception as exc:
                err = str(exc).lower()
                if ("ratelimit" in err or "202" in err) and attempt < 2:
                    await asyncio.sleep((attempt + 1) * 5)
                else:
                    raise
        return []

    def _sync_search(self, query: str, max_results: int) -> List[SearchResult]:
        return [
            SearchResult(
                query=query,
                title=item.get("title", ""),
                url=item.get("href", ""),
                snippet=item.get("body", ""),
            )
            for item in DDGS().text(query, max_results=max_results)
        ]


class TavilyProvider(SearchProvider):
    """Tavily search provider with circuit breaker."""

    def __init__(self, api_key: Optional[str] = None, max_results: int = 5):
        self.max_results = max_results
        self.client = AsyncTavilyClient(api_key=api_key)
        self.circuit_breaker = CircuitBreaker("tavily", failure_threshold=3, reset_timeout=60.0)

    @property
    def name(self) -> str:
        return "tavily"

    async def search(self, query: str, max_results: Optional[int] = None) -> List[SearchResult]:
        if not self.circuit_breaker.can_execute():
            raise CircuitOpenError("tavily", self.circuit_breaker.get_retry_after())

        results_count = max_results or self.max_results
        try:
            response = await asyncio.wait_for(
                self.client.search(query=query, max_results=results_count, search_depth="basic"),
                timeout=25.0,
            )
            self.circuit_breaker.record_success()
            return [
                SearchResult(
                    query=query,
                    title=item.get("title", ""),
                    url=item.get("url", ""),
                    snippet=item.get("content", ""),
                )
                for item in response.get("results", [])
            ]
        except CircuitOpenError:
            raise
        except Exception as exc:
            self.circuit_breaker.record_failure()
            err = str(exc).lower()
            if "rate" in err or "limit" in err or "429" in err:
                raise RateLimitError(f"Tavily rate limit: {exc}", retry_after=60, service="tavily")
            raise SearchError(f"Search failed for '{query}'", details=str(exc))


class WebSearchTool:
    """Web search dispatcher across configured search providers."""

    def __init__(self, max_results: int = 5, providers: Optional[List[SearchProvider]] = None):
        self.max_results = max_results
        self.providers = providers or [DuckDuckGoProvider(max_results)]

    async def search_async(self, query: str) -> List[SearchResult]:
        last_error: Optional[Exception] = None
        for provider in self.providers:
            try:
                return await provider.search(query, self.max_results)
            except (CircuitOpenError, RateLimitError, SearchError) as exc:
                logger.warning("Search provider %s failed: %s", provider.name, exc)
                last_error = exc
        if last_error:
            logger.error("All search providers failed: %s", last_error)
        return []


class ContentExtractor:
    """Extract clean article text from web pages using httpx and BeautifulSoup."""

    CONTENT_SELECTORS = (
        "article", "main", '[role="main"]', ".post-content",
        ".article-content", ".entry-content", ".content", "#content",
    )
    REMOVE_SELECTORS = (
        "script", "style", "nav", "footer", "header", "aside",
        ".sidebar", ".navigation", ".menu", ".comments", ".comment",
        ".advertisement", ".ad", ".ads", ".social-share", ".related-posts",
        '[role="navigation"]', '[role="complementary"]',
    )

    def __init__(self, timeout: int = 10, max_content_length: int = 2500):
        self.timeout = timeout
        self.max_content_length = max_content_length
        self.client_manager = HTTPClientManager.get_instance()
        self.circuit_breaker = CircuitBreaker("content_extraction", failure_threshold=10, reset_timeout=30.0)

    async def extract_content_async(self, url: str) -> Optional[str]:
        if not is_valid_url(url) or not self.circuit_breaker.can_execute():
            return None
        try:
            client = await self.client_manager.get_client()
            response = await client.get(url, timeout=self.timeout)
            response.raise_for_status()
            ctype = response.headers.get("content-type", "").lower()
            if not any(ct in ctype for ct in ("text/html", "application/xhtml")):
                return None
            extracted = self._parse_html(response.text)
            self.circuit_breaker.record_success()
            return extracted
        except httpx.HTTPStatusError as exc:
            self.circuit_breaker.record_failure()
            raise ContentExtractionError(
                f"HTTP error: {exc.response.status_code}",
                url=url,
                status_code=exc.response.status_code,
            )
        except Exception as exc:
            self.circuit_breaker.record_failure()
            logger.debug("Failed to extract %s: %s", url, exc)
            return None

    def _parse_html(self, html: str) -> Optional[str]:
        soup = BeautifulSoup(html, "html.parser")
        for selector in self.REMOVE_SELECTORS:
            for el in soup.select(selector):
                el.decompose()

        main_content = next(
            (el for sel in self.CONTENT_SELECTORS if (el := soup.select_one(sel)) is not None),
            soup.body,
        )
        if not main_content:
            return None

        text = main_content.get_text(separator="\n", strip=True)
        text = re.sub(r"\n\s*\n+", "\n\n", text)
        text = re.sub(r" +", " ", text)
        return text[: self.max_content_length]


def _build_search_providers() -> List[SearchProvider]:
    if config.search_provider == "tavily":
        return [TavilyProvider(api_key=config.tavily_api_key or None, max_results=config.max_search_results_per_query)]
    return [DuckDuckGoProvider(config.max_search_results_per_query)]


_search_impl = WebSearchTool(
    max_results=config.max_search_results_per_query,
    providers=_build_search_providers(),
)
_extractor_impl = ContentExtractor(timeout=10, max_content_length=2500)


def refresh_search_tools() -> None:
    """Rebuild search tool implementations from current runtime config."""
    global _search_impl
    _search_impl = WebSearchTool(
        max_results=config.max_search_results_per_query,
        providers=_build_search_providers(),
    )


def get_search_tool() -> WebSearchTool:
    return _search_impl


def get_content_extractor() -> ContentExtractor:
    return _extractor_impl
