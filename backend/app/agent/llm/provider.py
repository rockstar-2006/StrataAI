from dataclasses import dataclass

from langchain_core.language_models.chat_models import BaseChatModel

from app.core.config.settings import get_settings


@dataclass
class LLMOverride:
    provider: str | None = None
    model: str | None = None
    api_key: str | None = None


def get_llm(temperature: float = 0.0, override: LLMOverride | dict | None = None) -> BaseChatModel:
    """Return configured LangChain chat model, supporting per-request UI overrides."""
    settings = get_settings()

    if isinstance(override, dict):
        ov_provider = override.get("provider")
        ov_model = override.get("model")
        ov_key = override.get("api_key")
    elif override is not None:
        ov_provider = override.provider
        ov_model = override.model
        ov_key = override.api_key
    else:
        ov_provider = ov_model = ov_key = None

    provider = (ov_provider or settings.LLM_PROVIDER).lower()
    model = ov_model or settings.LLM_MODEL

    if provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=model or "gemini-2.5-flash",
            google_api_key=ov_key or settings.GEMINI_API_KEY,
            timeout=30,
            max_retries=1,
        )

    if provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        return ChatAnthropic(
            model=model or "claude-3-5-sonnet-latest",
            api_key=ov_key or settings.ANTHROPIC_API_KEY,
            temperature=temperature,
        )

    if provider == "groq":
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model or "llama-3.3-70b-versatile",
            api_key=ov_key or settings.GROQ_API_KEY,
            base_url="https://api.groq.com/openai/v1",
            temperature=temperature,
            timeout=30,
            max_retries=1,
        )

    from langchain_openai import ChatOpenAI

    return ChatOpenAI(
        model=model or "gpt-4o-mini",
        api_key=ov_key or settings.OPENAI_API_KEY,
        temperature=temperature,
        timeout=30,
        max_retries=1,
    )
