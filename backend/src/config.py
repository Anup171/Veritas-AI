"""Runtime configuration, environment loading, and validation."""

import os
from typing import Any, Callable, Dict, Literal, Optional, TypeVar
from urllib.parse import urlparse
from pydantic import BaseModel, Field, field_validator

from backend.src.exceptions import ConfigurationError

ProviderName = Literal["anthropic", "openai", "gemini", "groq"]
SearchProviderName = Literal["duckduckgo", "tavily"]
CitationStyleName = Literal["apa", "mla", "chicago", "ieee"]
ReasoningEffortLevel = Literal["low", "medium", "high", "xhigh"]

_T = TypeVar("_T")


def _env_opt(name: str, cast: Callable[[str], _T]) -> Optional[_T]:
    raw = os.getenv(name, "").strip()
    return cast(raw) if raw else None


class ResearchConfig(BaseModel):
    """Configuration for a single isolated research execution."""

    model_provider: ProviderName = Field(
        default_factory=lambda: os.getenv("MODEL_PROVIDER", "gemini").strip().lower()  # type: ignore[arg-type]
    )
    anthropic_api_key: str = Field(default_factory=lambda: os.getenv("ANTHROPIC_API_KEY", "").strip())
    google_api_key: str = Field(default_factory=lambda: os.getenv("GEMINI_API_KEY", "").strip())
    openai_api_key: str = Field(default_factory=lambda: os.getenv("OPENAI_API_KEY", "").strip())
    groq_api_key: str = Field(default_factory=lambda: os.getenv("GROQ_API_KEY", "").strip())
    openai_base_url: str = Field(
        default_factory=lambda: os.getenv("OPENAI_BASE_URL", "https://api.openai.com").strip()
    )

    model_name: str = Field(
        default_factory=lambda: os.getenv("MODEL_NAME", "gemini-3.6-flash").strip(),
        min_length=1,
        max_length=200,
    )
    summarization_model: str = Field(
        default_factory=lambda: os.getenv("SUMMARIZATION_MODEL", "gemini-3.5-flash-lite").strip(),
        min_length=1,
        max_length=200,
    )
    reasoning_effort: Optional[ReasoningEffortLevel] = Field(
        default_factory=lambda: _env_opt("REASONING_EFFORT", str.lower)  # type: ignore[arg-type]
    )
    temperature: Optional[float] = Field(
        default_factory=lambda: _env_opt("LLM_TEMPERATURE", float),
        ge=0.0,
        le=2.0,
    )
    max_tokens: Optional[int] = Field(
        default_factory=lambda: _env_opt("LLM_MAX_TOKENS", int),
        ge=256,
        le=128000,
    )

    search_provider: SearchProviderName = Field(
        default_factory=lambda: os.getenv("SEARCH_PROVIDER", "duckduckgo").strip().lower()  # type: ignore[arg-type]
    )
    tavily_api_key: str = Field(default_factory=lambda: os.getenv("TAVILY_API_KEY", "").strip())

    max_search_queries: int = Field(default_factory=lambda: int(os.getenv("MAX_SEARCH_QUERIES", "3")), ge=1, le=15)
    max_search_results_per_query: int = Field(
        default_factory=lambda: int(os.getenv("MAX_SEARCH_RESULTS_PER_QUERY", "3")), ge=1, le=20
    )
    min_credibility_score: int = Field(
        default_factory=lambda: int(os.getenv("MIN_CREDIBILITY_SCORE", "40")), ge=0, le=100
    )
    max_report_sections: int = Field(default_factory=lambda: int(os.getenv("MAX_REPORT_SECTIONS", "8")), ge=1, le=20)
    min_section_words: int = Field(default_factory=lambda: int(os.getenv("MIN_SECTION_WORDS", "200")), ge=50, le=4000)

    llm_request_timeout: float = Field(
        default_factory=lambda: float(os.getenv("LLM_REQUEST_TIMEOUT", "60")), ge=10.0, le=600.0
    )
    llm_max_retries: int = Field(default_factory=lambda: int(os.getenv("LLM_MAX_RETRIES", "2")), ge=0, le=5)
    research_timeout: float = Field(
        default_factory=lambda: float(os.getenv("RESEARCH_TIMEOUT", "600")), ge=30.0, le=3600.0
    )
    citation_style: CitationStyleName = Field(
        default_factory=lambda: os.getenv("CITATION_STYLE", "apa").strip().lower()  # type: ignore[arg-type]
    )

    @field_validator("openai_base_url")
    @classmethod
    def _validate_base_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        parsed = urlparse(cleaned)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError(f"Invalid OPENAI_BASE_URL: {value!r}")
        return cleaned

    @field_validator("model_name", "summarization_model")
    @classmethod
    def _strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Model identifier cannot be empty")
        return cleaned

    def with_overrides(self, overrides: Dict[str, Any]) -> "ResearchConfig":
        """Return a validated copy with non-None overrides applied."""
        merged = {**self.model_dump(), **{k: v for k, v in overrides.items() if v is not None}}
        try:
            return ResearchConfig.model_validate(merged)
        except Exception as exc:
            raise ConfigurationError(f"Invalid configuration parameter: {exc}") from exc

    def validate_credentials(self) -> None:
        """Verify required API credentials for the active LLM and search providers."""
        env_name, key_value = {
            "anthropic": ("ANTHROPIC_API_KEY", self.anthropic_api_key),
            "gemini": ("GEMINI_API_KEY", self.google_api_key),
            "openai": ("OPENAI_API_KEY", self.openai_api_key),
            "groq": ("GROQ_API_KEY", self.groq_api_key),
        }[self.model_provider]
        if not key_value.strip():
            raise ConfigurationError(f"{env_name} is required when using {self.model_provider}.")
        if self.search_provider == "tavily" and not self.tavily_api_key.strip():
            raise ConfigurationError("TAVILY_API_KEY is required when using Tavily search.")

    def to_public_snapshot(self) -> Dict[str, Any]:
        """Return non-secret defaults safe to expose via GET /api/config."""
        return {
            "model_provider": self.model_provider,
            "model_name": self.model_name,
            "summarization_model": self.summarization_model,
            "reasoning_effort": self.reasoning_effort,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            "openai_base_url": self.openai_base_url,
            "search_provider": self.search_provider,
            "max_search_queries": self.max_search_queries,
            "max_search_results_per_query": self.max_search_results_per_query,
            "min_credibility_score": self.min_credibility_score,
            "max_report_sections": self.max_report_sections,
            "min_section_words": self.min_section_words,
            "citation_style": self.citation_style,
        }


def load_default_config() -> ResearchConfig:
    """Create a baseline ResearchConfig from process environment variables."""
    return ResearchConfig()
