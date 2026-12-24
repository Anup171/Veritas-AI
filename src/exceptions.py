"""Exceptions for the Deep Research workflow."""

from typing import Optional


class DeepResearchError(Exception):
    """Base exception for research workflow errors."""

    def __init__(self, message: str, details: Optional[str] = None):
        super().__init__(message)
        self.message = message
        self.details = details

    def __str__(self) -> str:
        return f"{self.message}: {self.details}" if self.details else self.message


class PlanningError(DeepResearchError):
    """Errors during research planning."""


class SearchError(DeepResearchError):
    """Errors during web search."""


class RateLimitError(SearchError):
    """Rate limit exceeded on an external search provider."""

    def __init__(
        self,
        message: str = "Rate limit exceeded",
        retry_after: int = 60,
        service: str = "unknown",
    ):
        super().__init__(message)
        self.retry_after = retry_after
        self.service = service


class ContentExtractionError(DeepResearchError):
    """Failed to extract content from a URL."""

    def __init__(self, message: str, url: str, status_code: Optional[int] = None):
        super().__init__(message)
        self.url = url
        self.status_code = status_code


class ReportGenerationError(DeepResearchError):
    """Errors during report generation."""


class CircuitOpenError(DeepResearchError):
    """Circuit breaker is open for a temporarily unavailable service."""

    def __init__(self, service: str, retry_after: float):
        super().__init__(f"Circuit breaker open for {service}")
        self.service = service
        self.retry_after = retry_after
