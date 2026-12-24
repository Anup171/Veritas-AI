"""Structured exceptions for the VeritasAI Deep Research workflow."""

from typing import Optional


class DeepResearchError(Exception):
    """Base exception for research workflow errors."""

    error_code: str = "internal_error"

    def __init__(self, message: str, details: Optional[str] = None, error_code: Optional[str] = None):
        super().__init__(message)
        self.message = message
        self.details = details
        if error_code is not None:
            self.error_code = error_code

    def __str__(self) -> str:
        return f"{self.message}: {self.details}" if self.details else self.message


class ConfigurationError(DeepResearchError):
    """Invalid configuration, missing credentials, or unsupported parameter combination."""

    error_code = "configuration_error"


class ProviderError(DeepResearchError):
    """Upstream LLM or search API failure."""

    error_code = "provider_error"

    def __init__(
        self,
        message: str,
        provider: str = "unknown",
        status_code: Optional[int] = None,
        details: Optional[str] = None,
    ):
        super().__init__(message, details=details)
        self.provider = provider
        self.status_code = status_code


class PlanningError(DeepResearchError):
    """Errors during research planning."""

    error_code = "planning_error"


class SearchError(DeepResearchError):
    """Errors during web search."""

    error_code = "search_error"


class RateLimitError(SearchError):
    """Rate limit exceeded on an external search provider."""

    error_code = "rate_limit_error"

    def __init__(self, message: str = "Rate limit exceeded", retry_after: int = 60, service: str = "unknown"):
        super().__init__(message)
        self.retry_after = retry_after
        self.service = service


class SynthesisError(DeepResearchError):
    """Errors during source synthesis."""

    error_code = "synthesis_error"


class ReportGenerationError(DeepResearchError):
    """Errors during report generation."""

    error_code = "report_generation_error"


class CircuitOpenError(SearchError):
    """Circuit breaker is open for a temporarily unavailable service."""

    error_code = "circuit_open_error"

    def __init__(self, service: str, retry_after: float):
        super().__init__(f"Circuit breaker open for {service}")
        self.service = service
        self.retry_after = retry_after
