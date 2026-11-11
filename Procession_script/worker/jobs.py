"""The jobs table as a queue: claim with SKIP LOCKED, retry with backoff, recover stuck jobs."""

from dataclasses import dataclass
from datetime import timedelta
from typing import Literal
from uuid import UUID

from worker.db import DictConnection

JobType = Literal["parse", "explain"]

# Delay before retry 1, 2 and 3. After the last retry fails, the job and report fail.
RETRY_DELAYS = (timedelta(seconds=30), timedelta(minutes=2), timedelta(minutes=10))


@dataclass(frozen=True)
class Job:
    """A claimed job."""

    id: UUID
    report_id: UUID
    type: JobType
    attempts: int
    max_attempts: int


def requeue_stale(conn: DictConnection, stale_after: timedelta) -> int:
    """Put back jobs left `running` by a worker that died.

    Returns:
        How many jobs were put back.

    """
    cur = conn.execute(
        """UPDATE jobs SET status = 'pending', locked_at = NULL, locked_by = NULL
            WHERE status = 'running' AND locked_at < now() - %s""",
        (stale_after,),
    )
    conn.commit()
    return cur.rowcount


def claim(conn: DictConnection, worker_id: str) -> Job | None:
    """Claim the oldest due pending job. SKIP LOCKED stops two workers taking the same one.

    Returns:
        The job, or None when nothing is due.

    """
    row = conn.execute(
        """UPDATE jobs SET status = 'running', locked_at = now(), locked_by = %s
            WHERE id = (
              SELECT id FROM jobs
               WHERE status = 'pending' AND run_after <= now()
               ORDER BY created_at
               FOR UPDATE SKIP LOCKED
               LIMIT 1)
        RETURNING id, report_id, type, attempts, max_attempts""",
        (worker_id,),
    ).fetchone()
    conn.commit()
    return Job(**row) if row else None


def mark_done(conn: DictConnection, job: Job) -> None:
    """Mark a job finished. Call inside the handler's transaction so results and status commit together."""
    conn.execute(
        "UPDATE jobs SET status = 'done', locked_at = NULL, locked_by = NULL, last_error = NULL WHERE id = %s",
        (job.id,),
    )


def record_failure(conn: DictConnection, job: Job, error: str, user_message: str, retryable: bool = True) -> bool:
    """Count a failure: schedule a retry if any are left, otherwise fail the job and its report.

    Args:
        conn: DictConnection (committed here).
        job: The job that failed.
        error: Internal error summary for `last_error` (never test values).
        user_message: Readable message stored on the report if this was the last try.
        retryable: False for errors a retry can't fix, such as an unreadable file.

    Returns:
        True if a retry was scheduled.

    """
    attempts = job.attempts + 1
    if retryable and attempts <= job.max_attempts:
        delay = RETRY_DELAYS[min(attempts, len(RETRY_DELAYS)) - 1]
        conn.execute(
            """UPDATE jobs SET status = 'pending', attempts = %s, run_after = now() + %s,
                      locked_at = NULL, locked_by = NULL, last_error = %s WHERE id = %s""",
            (attempts, delay, error[:1000], job.id),
        )
        conn.commit()
        return True

    conn.execute(
        """UPDATE jobs SET status = 'failed', attempts = %s, locked_at = NULL, locked_by = NULL, last_error = %s
            WHERE id = %s""",
        (attempts, error[:1000], job.id),
    )
    conn.execute(
        "UPDATE reports SET status = 'failed', failed_step = %s, error_message = %s WHERE id = %s",
        (job.type, user_message, job.report_id),
    )
    conn.commit()
    return False
