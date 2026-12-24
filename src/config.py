"""Runtime configuration loaded from process environment variables."""

import os
from pydantic import BaseModel, Field


class ResearchConfig(BaseModel):
    """Configuration for the research agent."""

    model_provider: str = Field(
        default=os.getenv("MODEL_PROVIDER", "gemini"),
        description="Model provider: 'anthropic', 'openai', 'gemini', 'groq', 'ollama', or 'llamacpp'",
    )
    anthropic_api_key: str = Field(default_factory=lambda: os.getenv("ANTHROPIC_API_KEY", ""))
    google_api_key: str = Field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    openai_api_key: str = Field(default_factory=lambda: os.getenv("OPENAI_API_KEY", ""))
    groq_api_key: str = Field(default_factory=lambda: os.getenv("GROQ_API_KEY", ""))

    openai_base_url: str = Field(
        default=os.getenv("OPENAI_BASE_URL", "https://api.openai.com")
    )
    ollama_base_url: str = Field(
        default=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    )
    llamacpp_base_url: str = Field(
        default=os.getenv("LLAMACPP_BASE_URL", "http://localhost:8080")
    )

    model_name: str = Field(default=os.getenv("MODEL_NAME", "gemini-3.5-flash"))
    summarization_model: str = Field(
        default=os.getenv("SUMMARIZATION_MODEL", "gemini-3.5-flash-lite")
    )
    reasoning_effort: str = Field(default=os.getenv("REASONING_EFFORT", "low"))

    search_provider: str = Field(default=os.getenv("SEARCH_PROVIDER", "duckduckgo"))
    tavily_api_key: str = Field(default_factory=lambda: os.getenv("TAVILY_API_KEY", ""))

    max_search_queries: int = Field(default=int(os.getenv("MAX_SEARCH_QUERIES", "3")))
    max_search_results_per_query: int = Field(
        default=int(os.getenv("MAX_SEARCH_RESULTS_PER_QUERY", "3"))
    )
    min_credibility_score: int = Field(
        default=int(os.getenv("MIN_CREDIBILITY_SCORE", "40"))
    )
    max_report_sections: int = Field(default=int(os.getenv("MAX_REPORT_SECTIONS", "8")))
    min_section_words: int = Field(default=200)

    llm_request_timeout: float = Field(
        default=float(os.getenv("LLM_REQUEST_TIMEOUT", "60"))
    )
    llm_max_retries: int = Field(default=int(os.getenv("LLM_MAX_RETRIES", "2")))
    research_timeout: float = Field(
        default=float(os.getenv("RESEARCH_TIMEOUT", "600"))
    )
    citation_style: str = Field(default=os.getenv("CITATION_STYLE", "apa"))

    def validate_config(self) -> bool:
        """Validate that required provider credentials or local endpoints are available."""
        if self.model_provider == "anthropic":
            if not self.anthropic_api_key:
                raise ValueError("ANTHROPIC_API_KEY is required when using Anthropic.")
        elif self.model_provider == "gemini":
            if not self.google_api_key:
                raise ValueError("GEMINI_API_KEY is required when using Gemini.")
        elif self.model_provider == "openai":
            if not self.openai_api_key:
                raise ValueError("OPENAI_API_KEY is required when using OpenAI.")
        elif self.model_provider == "groq":
            if not self.groq_api_key:
                raise ValueError("GROQ_API_KEY is required when using Groq.")
        elif self.model_provider == "ollama":
            import httpx

            try:
                resp = httpx.get(f"{self.ollama_base_url}/api/tags", timeout=5.0)
                if resp.status_code != 200:
                    raise ValueError(f"Ollama server not accessible at {self.ollama_base_url}")
            except httpx.RequestError as e:
                raise ValueError(f"Cannot connect to Ollama at {self.ollama_base_url}: {e}") from e
        elif self.model_provider == "llamacpp":
            import httpx

            try:
                resp = httpx.get(f"{self.llamacpp_base_url}/health", timeout=5.0)
                if resp.status_code not in (200, 404):
                    raise ValueError(f"llama.cpp server not accessible at {self.llamacpp_base_url}")
            except httpx.RequestError as e:
                raise ValueError(f"Cannot connect to llama.cpp at {self.llamacpp_base_url}: {e}") from e
        else:
            raise ValueError(f"Invalid MODEL_PROVIDER: {self.model_provider}")

        if self.search_provider == "tavily" and not self.tavily_api_key:
            raise ValueError("TAVILY_API_KEY is required when using Tavily search.")

        return True


config = ResearchConfig()
