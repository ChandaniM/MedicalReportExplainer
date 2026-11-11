"""Records every AI call in ai_calls (tokens, latency, prompt version), so outputs can be audited."""

from uuid import UUID

from worker.db import Pool
from worker.providers.base import AIResult


def log_ai_call(
    pool: Pool,
    job_id: UUID,
    purpose: str,
    prompt_version: str,
    latency_ms: int,
    result: AIResult | None,
    provider: str,
    model: str,
) -> None:
    """Insert one ai_calls row on its own connection, so it is kept even if the job rolls back.

    Args:
        pool: Connection pool.
        job_id: The job that made the call.
        purpose: "extract" or "explain".
        prompt_version: Version constant of the prompt used.
        latency_ms: Wall-clock time of the call.
        result: The result, or None when the call failed.
        provider: Provider name.
        model: Model requested (or returned).

    """
    with pool.connection() as conn:
        conn.execute(
            """INSERT INTO ai_calls (job_id, purpose, provider, model, prompt_version, input_tokens, output_tokens,
                                     latency_ms, ok)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                job_id,
                purpose,
                provider,
                result.model if result else model,
                prompt_version,
                result.input_tokens if result else None,
                result.output_tokens if result else None,
                latency_ms,
                result is not None,
            ),
        )
