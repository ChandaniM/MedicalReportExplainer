"""Provider selection."""

from worker.config import Settings
from worker.providers.base import Provider


def get_provider(settings: Settings) -> Provider:
    """Return the provider named by AI_PROVIDER.

    Raises:
        ValueError: anthropic is selected without ANTHROPIC_API_KEY.

    """
    if settings.ai_provider == "anthropic":
        if not settings.anthropic_api_key:
            raise ValueError("AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY")
        from worker.providers.anthropic_provider import AnthropicProvider

        return AnthropicProvider(settings)
    from worker.providers.mock import MockProvider

    return MockProvider()
