"""LLM provider capability resolution, validation, and model construction."""

from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple

from langchain_core.language_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from langchain_openai import ChatOpenAI

from backend.src.config import ReasoningEffortLevel, ResearchConfig
from backend.src.exceptions import ConfigurationError

DEFAULT_MAX_TOKENS = 8192
ALL_EFFORTS: Tuple[ReasoningEffortLevel, ...] = ("low", "medium", "high", "xhigh")


@dataclass(frozen=True)
class ModelCapabilities:
    """Parameter compatibility rules for a provider/model pair."""

    supported_efforts: Tuple[ReasoningEffortLevel, ...]
    supports_temperature: bool


def resolve_model_capabilities(provider: str, model_name: str) -> ModelCapabilities:
    """Determine parameter compatibility for a given provider and model ID."""
    lower = model_name.strip().lower()

    if provider == "anthropic":
        return ModelCapabilities(supported_efforts=(), supports_temperature=True)
    if provider == "openai":
        if lower.startswith(("gpt-5", "gpt-6", "o1", "o3", "o4")):
            return ModelCapabilities(supported_efforts=ALL_EFFORTS, supports_temperature=False)
        return ModelCapabilities(supported_efforts=(), supports_temperature=True)
    if provider == "groq":
        if "gpt-oss" in lower:
            return ModelCapabilities(supported_efforts=("low", "medium", "high"), supports_temperature=True)
        if "qwen3" in lower:
            return ModelCapabilities(supported_efforts=ALL_EFFORTS, supports_temperature=True)
        return ModelCapabilities(supported_efforts=(), supports_temperature=True)
    if provider == "gemini":
        efforts = ALL_EFFORTS if "gemini-3" in lower else ()
        return ModelCapabilities(supported_efforts=efforts, supports_temperature=True)

    raise ConfigurationError(f"Unsupported model provider: {provider!r}")


def validate_model_parameters(
    cfg: ResearchConfig,
    model_name: str,
    *,
    strict_effort: bool = True,
) -> ModelCapabilities:
    """Validate that user-provided parameters are compatible with the target model."""
    caps = resolve_model_capabilities(cfg.model_provider, model_name)

    if cfg.reasoning_effort is not None and strict_effort:
        if not caps.supported_efforts:
            raise ConfigurationError(
                f"reasoning_effort='{cfg.reasoning_effort}' is not supported by "
                f"{cfg.model_provider} model '{model_name}'. Omit reasoning_effort for this model."
            )
        if cfg.reasoning_effort not in caps.supported_efforts:
            allowed = ", ".join(caps.supported_efforts)
            raise ConfigurationError(
                f"reasoning_effort='{cfg.reasoning_effort}' is not supported by "
                f"{cfg.model_provider} model '{model_name}'. Supported levels: {allowed}."
            )

    if cfg.temperature is not None and not caps.supports_temperature and cfg.temperature != 1.0:
        raise ConfigurationError(
            f"Custom temperature={cfg.temperature} is not supported by "
            f"{cfg.model_provider} reasoning model '{model_name}'. Leave temperature unset."
        )

    return caps


def validate_run_config(cfg: ResearchConfig) -> None:
    """Validate credentials and parameter compatibility for a research run."""
    cfg.validate_credentials()
    validate_model_parameters(cfg, cfg.model_name, strict_effort=True)
    if cfg.summarization_model != cfg.model_name:
        validate_model_parameters(cfg, cfg.summarization_model, strict_effort=False)


def build_chat_model(
    cfg: ResearchConfig,
    *,
    default_temperature: float = 0.7,
    model_override: Optional[str] = None,
) -> BaseChatModel:
    """Construct a LangChain chat model honoring every validated ResearchConfig option."""
    is_auxiliary = model_override is not None and model_override != cfg.model_name
    model_name = model_override or cfg.model_name
    provider = cfg.model_provider
    caps = validate_model_parameters(cfg, model_name, strict_effort=not is_auxiliary)

    max_tokens = cfg.max_tokens if cfg.max_tokens is not None else DEFAULT_MAX_TOKENS
    effort = (
        cfg.reasoning_effort
        if cfg.reasoning_effort is not None and cfg.reasoning_effort in caps.supported_efforts
        else None
    )
    common: Dict[str, Any] = {
        "model": model_name,
        "timeout": float(cfg.llm_request_timeout),
        "max_retries": int(cfg.llm_max_retries),
    }

    if provider == "gemini":
        kwargs: Dict[str, Any] = {
            **common,
            "google_api_key": cfg.google_api_key,
            "max_output_tokens": max_tokens,
        }
        if effort is not None:
            kwargs["reasoning_effort"] = effort
        if cfg.temperature is not None:
            kwargs["temperature"] = cfg.temperature
        elif "gemini-3" not in model_name.lower():
            kwargs["temperature"] = default_temperature
        return ChatGoogleGenerativeAI(**kwargs)

    if provider == "groq":
        kwargs = {
            **common,
            "groq_api_key": cfg.groq_api_key,
            "max_tokens": max_tokens,
            "temperature": cfg.temperature if cfg.temperature is not None else default_temperature,
        }
        if effort is not None:
            kwargs["reasoning_effort"] = effort
        return ChatGroq(**kwargs)

    if provider == "anthropic":
        return ChatOpenAI(
            **common,
            base_url="https://api.anthropic.com/v1/",
            api_key=cfg.anthropic_api_key,
            max_tokens=max_tokens,
            temperature=cfg.temperature if cfg.temperature is not None else default_temperature,
        )

    if provider == "openai":
        kwargs = {
            **common,
            "base_url": f"{cfg.openai_base_url.rstrip('/')}/v1",
            "api_key": cfg.openai_api_key,
            "max_tokens": max_tokens,
        }
        if caps.supports_temperature:
            kwargs["temperature"] = cfg.temperature if cfg.temperature is not None else default_temperature
        if effort is not None:
            kwargs["reasoning_effort"] = effort
        return ChatOpenAI(**kwargs)

    raise ConfigurationError(f"Unsupported model provider: {provider!r}")
