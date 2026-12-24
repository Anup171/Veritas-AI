"""Async web search, content extraction, and per-run search-tool factories."""

from abc import ABC, abstractmethod
import asyncio
from dataclasses import dataclass, field
import logging
import re
import time
from typing import List, Optional
from urllib.parse import urlparse

from bs4 import BeautifulSoup
from ddgs import DDGS
import httpx
from tavily import AsyncTavilyClient

from backend.src.config import ResearchConfig
from backend.src.exceptions import (
    CircuitOpenError,
    ConfigurationError,
    ProviderError,
    RateLimitError,
    SearchError,
)
from backend.src.state import SearchResult
from backend.src.utils.credibility import is_blocked_nsfw

logger = logging.getLogger(__name__)


@dataclass
class CircuitBreaker:
    """Cooldown-based circuit breaker for external search/extraction providers."""

    name: str
    failure_threshold: int = 5
    reset_timeout: float = 30.0
    _failures: int = field(default=0, init=False)
    _opened_at: Optional[float] = field(default=None, init=False)

    def can_execute(self) -> bool:
        if self._opened_at is None:
            return True
        if (time.time() - self._opened_at) >= self.reset_timeout:
            # Allow one half-open probe while keeping other callers paused for reset_timeout
            self._opened_at = time.time()
            return True
        return False

    def record_success(self) -> None:
        self._failures = 0
        self._opened_at = None

    def record_failure(self) -> None:
        self._failures += 1
        if self._failures >= self.failure_threshold:
            self._opened_at = time.time()

    def get_retry_after(self) -> float:
        if self._opened_at is None:
            return 0.0
        return max(0.0, self.reset_timeout - (time.time() - self._opened_at))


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
    """DuckDuckGo search provider with pacing and circuit breaker."""

    RELIABLE_BACKENDS = "yahoo,google,bing,duckduckgo,wikipedia"

    def __init__(self, max_results: int = 5):
        self.max_results = max_results
        self.last_search_time = 0.0
        self.min_delay = 1.5
        self._lock = asyncio.Lock()
        self.circuit_breaker = CircuitBreaker("duckduckgo", failure_threshold=3, reset_timeout=60.0)

    @property
    def name(self) -> str:
        return "duckduckgo"

    @staticmethod
    def _simplify_query(query: str, max_terms: Optional[int] = None) -> str:
        """Strip Boolean operators/quotes so DDGS backends avoid timeouts and empty results."""
        cleaned = re.sub(r'["\'()]|\b(?:OR|AND|NOT)\b', " ", query)
        terms = [term for term in cleaned.split() if term]
        if max_terms is not None:
            terms = terms[:max_terms]
        return " ".join(terms) or query.strip()

    async def search(self, query: str, max_results: Optional[int] = None) -> List[SearchResult]:
        if not self.circuit_breaker.can_execute():
            raise CircuitOpenError("duckduckgo", self.circuit_breaker.get_retry_after())

        results_count = max_results or self.max_results
        async with self._lock:
            elapsed = time.time() - self.last_search_time
            if elapsed < self.min_delay:
                await asyncio.sleep(self.min_delay - elapsed)
            self.last_search_time = time.time()

        try:
            results = await self._execute_search(query, results_count)
            self.circuit_breaker.record_success()
            return results
        except Exception as exc:
            self.circuit_breaker.record_failure()
            err = str(exc).lower()
            if "ratelimit" in err or "202" in err:
                raise RateLimitError(f"DuckDuckGo rate limit: {exc}", retry_after=60, service="duckduckgo") from exc
            raise SearchError(f"DuckDuckGo search failed for '{query}'", details=str(exc)) from exc

    async def _execute_search(self, query: str, max_results: int) -> List[SearchResult]:
        candidates: List[str] = []
        for q in (
            self._simplify_query(query),
            self._simplify_query(query, max_terms=6),
            self._simplify_query(query, max_terms=4),
        ):
            if q and q not in candidates:
                candidates.append(q)

        last_exc: Optional[Exception] = None
        for attempt, active_query in enumerate(candidates):
            try:
                results = await asyncio.wait_for(
                    asyncio.to_thread(self._sync_search, active_query, max_results, self.RELIABLE_BACKENDS),
                    timeout=25.0,
                )
                if results:
                    return results
                last_exc = SearchError(f"No valid web search results returned for '{active_query}'.")
            except Exception as exc:
                last_exc = exc
                err = str(exc).lower()
                if ("ratelimit" in err or "202" in err) and attempt < len(candidates) - 1:
                    await asyncio.sleep((attempt + 1) * 3)
                elif attempt == len(candidates) - 1:
                    raise
                logger.warning("DDGS attempt %d failed for %r (%s); retrying simplified query.", attempt + 1, active_query, exc)
        if last_exc:
            raise last_exc
        return []

    def _sync_search(
        self,
        query: str,
        max_results: int,
        backend: str = RELIABLE_BACKENDS,
    ) -> List[SearchResult]:
        fetch_count = min(max(max_results * 2, max_results), 20)
        cleaned: List[SearchResult] = []
        for item in DDGS(timeout=15).text(
            query,
            max_results=fetch_count,
            safesearch="on",
            backend=backend,
        ):
            url = item.get("href", "")
            title = item.get("title", "")
            snippet = item.get("body", "")
            if not is_valid_url(url):
                logger.debug("Skipped non-HTTP/relative search result: %s", url)
                continue
            if is_blocked_nsfw(url, title, snippet):
                logger.warning("Excluded unsafe/NSFW search result from DuckDuckGo: %s", url)
                continue
            cleaned.append(SearchResult(query=query, title=title, url=url, snippet=snippet))
            if len(cleaned) >= max_results:
                break
        return cleaned


class TavilyProvider(SearchProvider):
    """Tavily search provider with circuit breaker."""

    def __init__(self, api_key: str, max_results: int = 5):
        if not api_key.strip():
            raise ConfigurationError("TAVILY_API_KEY is required for Tavily search.")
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
            cleaned: List[SearchResult] = []
            for item in response.get("results", []):
                url = item.get("url", "")
                title = item.get("title", "")
                snippet = item.get("content", "")
                if is_blocked_nsfw(url, title, snippet):
                    logger.warning("Excluded unsafe/NSFW search result from Tavily: %s", url)
                    continue
                cleaned.append(SearchResult(query=query, title=title, url=url, snippet=snippet))
            return cleaned
        except Exception as exc:
            self.circuit_breaker.record_failure()
            err = str(exc).lower()
            if "unauthorized" in err or "invalid api key" in err or "401" in err:
                raise ProviderError(
                    f"Tavily authentication failed: {exc}",
                    provider="tavily",
                    status_code=401,
                ) from exc
            if "rate" in err or "limit" in err or "429" in err:
                raise RateLimitError(f"Tavily rate limit: {exc}", retry_after=60, service="tavily") from exc
            raise SearchError(f"Tavily search failed for '{query}'", details=str(exc)) from exc


class WebSearchTool:
    """Web search executor backed by an explicit SearchProvider."""

    def __init__(self, provider: SearchProvider, max_results: int = 5):
        self.provider = provider
        self.max_results = max_results

    async def search_async(self, query: str) -> List[SearchResult]:
        return await self.provider.search(query, self.max_results)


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


def create_search_tool(cfg: ResearchConfig) -> WebSearchTool:
    """Create an isolated WebSearchTool configured from cfg."""
    if cfg.search_provider == "tavily":
        provider: SearchProvider = TavilyProvider(
            api_key=cfg.tavily_api_key,
            max_results=cfg.max_search_results_per_query,
        )
    elif cfg.search_provider == "duckduckgo":
        provider = DuckDuckGoProvider(max_results=cfg.max_search_results_per_query)
    else:
        raise ConfigurationError(f"Unsupported search provider: {cfg.search_provider!r}")
    return WebSearchTool(provider=provider, max_results=cfg.max_search_results_per_query)


def create_content_extractor(timeout: int = 10, max_content_length: int = 2500) -> ContentExtractor:
    """Create a ContentExtractor instance."""
    return ContentExtractor(timeout=timeout, max_content_length=max_content_length)
