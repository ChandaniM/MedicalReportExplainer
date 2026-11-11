"""The swappable AI provider interface. `AI_PROVIDER` picks the implementation."""

from dataclasses import dataclass
from typing import Any, Protocol

EXTRACT_PROMPT_VERSION = "extract-v1"
EXPLAIN_PROMPT_VERSION = "explain-v1"


class AIRefusedError(Exception):
    """The model (and any fallback) declined the request."""


@dataclass(frozen=True)
class AIResult:
    """Raw JSON text from the model plus what ai_calls needs to log."""

    text: str
    provider: str
    model: str
    input_tokens: int | None
    output_tokens: int | None


class Provider(Protocol):
    """Reads reports and writes explanations. Never decides severity."""

    name: str

    def extract(self, file_bytes: bytes, mime: str, repair_hint: str | None = None) -> AIResult:
        """Read a report file into JSON matching shared/extraction.schema.json.

        Args:
            file_bytes: The original file.
            mime: Its detected MIME type.
            repair_hint: Validation errors from a previous attempt, for the one repair retry.

        """
        ...

    def explain(self, payload: dict[str, Any], repair_hint: str | None = None) -> AIResult:
        """Write one explanation as JSON from the reviewed passages in `payload` only.

        Args:
            payload: Test, value, direction, age band, sex and passages.
            repair_hint: Validation errors from a previous attempt.

        """
        ...
