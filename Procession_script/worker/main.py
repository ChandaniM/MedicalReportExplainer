"""Worker entry point: claim a job, run it, record the result, repeat. Run more copies to scale.

On SIGTERM it finishes the current job, then exits.
"""

import json
import logging
import signal
import sys
import time
from datetime import timedelta
from types import FrameType

from worker import catalog
from worker.ai import InvalidAIOutputError
from worker.config import Settings, get_settings
from worker.db import Pool, create_pool
from worker.handlers import Context, PermanentJobError, handle_explain, handle_parse
from worker.jobs import Job, claim, record_failure, requeue_stale
from worker.providers import get_provider
from worker.providers.base import AIRefusedError
from worker.storage import Storage

log = logging.getLogger("worker")

USER_MESSAGES = {
    "parse": "We couldn't read this file. Try a clearer photo or the original PDF.",
    "explain": "We couldn't prepare your explanation. Please try again.",
}
REFUSED_MESSAGE = "We couldn't read this file automatically. Please try a clearer copy of the report."


class JsonFormatter(logging.Formatter):
    """One JSON object per line, with ids and statuses only (never test values)."""

    _EXTRA_KEYS = ("job_id", "report_id", "job_type", "reason", "retry", "error_type", "requeued")

    def format(self, record: logging.LogRecord) -> str:
        """Render a log record as JSON."""
        entry = {"level": record.levelname, "msg": record.getMessage(), "logger": record.name}
        entry.update({key: getattr(record, key) for key in self._EXTRA_KEYS if hasattr(record, key)})
        return json.dumps(entry)


class Stopper:
    """Turns SIGTERM/SIGINT into a flag the loop checks between jobs."""

    def __init__(self) -> None:
        """Install the signal handlers."""
        self.stopping = False
        signal.signal(signal.SIGTERM, self._stop)
        signal.signal(signal.SIGINT, self._stop)

    def _stop(self, signum: int, _frame: FrameType | None) -> None:
        """Ask the loop to exit after the current job."""
        log.info("Stop requested", extra={"reason": signal.Signals(signum).name})
        self.stopping = True


def run_job(ctx: Context, pool: Pool, job: Job) -> None:
    """Run one job and record success or failure. Never raises."""
    fields = {"job_id": str(job.id), "report_id": str(job.report_id), "job_type": job.type}
    try:
        (handle_parse if job.type == "parse" else handle_explain)(ctx, job)
        log.info("Job done", extra=fields)
        return
    except PermanentJobError as error:
        retryable, message, kind = False, str(error), "permanent"
    except AIRefusedError:
        retryable, message, kind = job.type != "parse", REFUSED_MESSAGE, "refused"
    except InvalidAIOutputError:
        retryable, message, kind = True, USER_MESSAGES[job.type], "invalid_ai_output"
    except Exception as error:  # noqa: BLE001 - any other failure is retried, then reported
        retryable, message, kind = True, USER_MESSAGES[job.type], type(error).__name__
        log.exception("Job failed", extra={**fields, "error_type": kind})

    with pool.connection() as conn:
        retry = record_failure(conn, job, error=kind, user_message=message, retryable=retryable)
    log.warning("Job failure recorded", extra={**fields, "error_type": kind, "retry": retry})


def run(settings: Settings) -> None:
    """Run the job loop until a stop signal arrives."""
    if not catalog.CRITICAL_LIMITS_APPROVED:
        log.warning("Critical limits in catalog.py are placeholders and need clinical sign-off before launch")
    pool = create_pool(settings.database_url)
    ctx = Context(pool=pool, storage=Storage(settings), provider=get_provider(settings), settings=settings)
    stopper = Stopper()
    stale_after = timedelta(minutes=settings.stale_job_minutes)
    log.info("Worker started", extra={"reason": f"provider={ctx.provider.name}"})

    while not stopper.stopping:
        try:
            with pool.connection() as conn:
                requeued = requeue_stale(conn, stale_after)
                if requeued:
                    log.warning("Requeued stuck jobs", extra={"requeued": requeued})
                job = claim(conn, settings.worker_id)
        except Exception:  # noqa: BLE001 - database blip: wait and try again
            log.exception("Polling failed")
            job = None
        if job is None:
            time.sleep(settings.worker_poll_seconds)
            continue
        run_job(ctx, pool, job)

    pool.close()
    log.info("Worker stopped")


def main() -> None:
    """Configure logging and start the loop."""
    settings = get_settings()
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=settings.log_level, handlers=[handler])
    logging.getLogger("httpx2").setLevel(logging.WARNING)
    run(settings)


if __name__ == "__main__":
    main()
