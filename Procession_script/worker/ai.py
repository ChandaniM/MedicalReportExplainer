"""Calls the provider, validates the JSON with Pydantic, and allows one repair attempt."""

import time
from collections.abc import Callable
from typing import TypeVar
from uuid import UUID

from pydantic import BaseModel, ValidationError

from worker.ai_log import log_ai_call
from worker.db import Pool
from worker.providers.base import AIRefusedError, AIResult

ModelT = TypeVar("ModelT", bound=BaseModel)
MAX_TRIES = 2  # the first call plus one repair attempt
MAX_HINT_ERRORS = 10


class InvalidAIOutputError(Exception):
    """The output failed validation even after the repair attempt."""


def _hint_from(error: ValidationError) -> str:
    """Summarise validation errors for the repair prompt (field paths and messages only)."""
    lines = [f"- {'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in error.errors()[:MAX_HINT_ERRORS]]
    return "\n".join(lines)


def call_validated(
    pool: Pool,
    job_id: UUID,
    purpose: str,
    prompt_version: str,
    model_cls: type[ModelT],
    call: Callable[[str | None], AIResult],
    provider_name: str,
    model_name: str,
) -> ModelT:
    """Run an AI call until its output validates, at most twice. Every call is logged.

    Args:
        pool: For ai_calls logging.
        job_id: The current job.
        purpose: "extract" or "explain".
        prompt_version: Prompt version constant.
        model_cls: Pydantic model the output must match.
        call: Makes one provider call; receives the repair hint (None the first time).
        provider_name: For the log.
        model_name: For the log when the call fails before returning a model name.

    Returns:
        The validated output.

    Raises:
        AIRefusedError: The model declined.
        InvalidAIOutputError: Still invalid after the repair attempt.

    """
    hint: str | None = None
    for _ in range(MAX_TRIES):
        started = time.monotonic()
        result: AIResult | None = None
        try:
            result = call(hint)
        except ValueError as error:  # truncated output: treat like invalid JSON
            hint = str(error)
            continue
        finally:
            elapsed = int((time.monotonic() - started) * 1000)
            log_ai_call(pool, job_id, purpose, prompt_version, elapsed, result, provider_name, model_name)
        assert result is not None  # set whenever call() returned
        try:
            return model_cls.model_validate_json(result.text)
        except ValidationError as error:
            hint = _hint_from(error)
    raise InvalidAIOutputError(f"{purpose} output failed validation after a repair attempt")


__all__ = ["AIRefusedError", "InvalidAIOutputError", "call_validated"]
