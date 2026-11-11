"""Job handlers: parse (read the file into rows) and explain (flag and explain confirmed rows).

AI calls run outside any transaction, so a user deleting a report never waits on the AI.
Results are written in one short transaction that first re-checks the report's status.
"""

import logging
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from psycopg.types.json import Jsonb

from worker.ai import call_validated
from worker.config import Settings
from worker.db import DictConnection, Pool
from worker.explain import ExplanationRecord, Person, Row, build_explanations
from worker.jobs import Job, mark_done
from worker.knowledge import Direction, Passage, find_passages
from worker.normalize import normalize_row
from worker.providers.base import EXPLAIN_PROMPT_VERSION, EXTRACT_PROMPT_VERSION, Provider
from worker.rules import classify
from worker.schemas import ExplanationOut, Extraction
from worker.storage import Storage

log = logging.getLogger(__name__)


class PermanentJobError(Exception):
    """A failure that retrying can't fix. Its message is shown to the user."""


@dataclass(frozen=True)
class Context:
    """What handlers need."""

    pool: Pool
    storage: Storage
    provider: Provider
    settings: Settings


def _report(conn: DictConnection, report_id: UUID, lock: bool = False) -> dict[str, Any] | None:
    """Load a report row, optionally locking it for the final write."""
    sql = "SELECT id, user_id, status, file_key, file_mime FROM reports WHERE id = %s" + (" FOR UPDATE" if lock else "")
    row: dict[str, Any] | None = conn.execute(sql, (report_id,)).fetchone()
    return row


def _finish_skipped(conn: DictConnection, job: Job, reason: str) -> None:
    """Close a job whose report was deleted or moved on (e.g. the user deleted it mid-read)."""
    log.info("Skipping job", extra={"job_id": str(job.id), "reason": reason})
    mark_done(conn, job)
    conn.commit()


def handle_parse(ctx: Context, job: Job) -> None:
    """Read the uploaded file with the AI, normalise rows, store them, and move to needs_review."""
    with ctx.pool.connection() as conn:
        report = _report(conn, job.report_id)
        if report is None or report["status"] != "parsing":
            _finish_skipped(conn, job, "report not in parsing")
            return

    file_bytes = ctx.storage.get(report["file_key"])
    extraction = call_validated(
        ctx.pool,
        job.id,
        "extract",
        EXTRACT_PROMPT_VERSION,
        Extraction,
        lambda hint: ctx.provider.extract(file_bytes, report["file_mime"], hint),
        ctx.provider.name,
        ctx.settings.anthropic_model,
    )

    with ctx.pool.connection() as conn, conn.transaction():
        locked = _report(conn, job.report_id, lock=True)
        if locked is None or locked["status"] != "parsing":
            mark_done(conn, job)
            return
        conn.execute("DELETE FROM test_results WHERE report_id = %s", (job.report_id,))  # idempotent on retry
        for position, test in enumerate(extraction.tests):
            norm = normalize_row(test.name, test.value, test.unit, test.ref_range_text, (test.ref_low, test.ref_high))
            conn.execute(
                """INSERT INTO test_results (report_id, position, raw_name, test_code, display_name, value_num, value_text,
                                             unit, ref_low, ref_high, ref_text, flag_on_report, confidence, page, ai_snapshot)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (
                    job.report_id,
                    position,
                    test.name,
                    norm.test.code if norm.test else None,
                    norm.test.display_name if norm.test else None,
                    norm.value_num,
                    test.value,
                    test.unit,
                    norm.ref_low,
                    norm.ref_high,
                    test.ref_range_text,
                    test.flag_on_report,
                    test.confidence,
                    test.page,
                    Jsonb(test.model_dump()),
                ),
            )
        conn.execute(
            "UPDATE reports SET status = 'needs_review', lab_name = %s, report_date = %s WHERE id = %s",
            (extraction.lab_name, _valid_date(extraction.report_date), job.report_id),
        )
        mark_done(conn, job)


def _valid_date(text: str | None) -> date | None:
    """Parse an ISO date, dropping impossible dates such as 2026-02-31."""
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _age(born: date | None, today: date) -> int | None:
    """Whole years between birth and today."""
    if born is None:
        return None
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def handle_explain(ctx: Context, job: Job) -> None:
    """Flag every confirmed row in code, explain it, and move the report to explained."""
    with ctx.pool.connection() as conn:
        report = _report(conn, job.report_id)
        if report is None or report["status"] != "explaining":
            _finish_skipped(conn, job, "report not in explaining")
            return
        user = conn.execute("SELECT sex, date_of_birth FROM users WHERE id = %s", (report["user_id"],)).fetchone()
        db_rows = conn.execute(
            """SELECT id, raw_name, value_text, unit, ref_text, ref_low, ref_high, user_edited
                 FROM test_results WHERE report_id = %s ORDER BY position""",
            (job.report_id,),
        ).fetchall()

    person = Person(sex=user["sex"] if user else None, age=_age(user["date_of_birth"] if user else None, date.today()))
    rows = []
    for db_row in db_rows:
        # Rows the AI read may fall back to its range numbers; rows the user edited use only their text.
        ai_range = None if db_row["user_edited"] else _float_pair(db_row["ref_low"], db_row["ref_high"])
        norm = normalize_row(db_row["raw_name"], db_row["value_text"], db_row["unit"], db_row["ref_text"], ai_range)
        rows.append(
            Row(
                db_row["id"],
                db_row["raw_name"],
                db_row["value_text"],
                db_row["unit"],
                db_row["ref_text"],
                norm,
                classify(norm, person.sex),
            )
        )

    def lookup(test_code: str, direction: Direction) -> list[Passage]:
        with ctx.pool.connection() as conn:
            return find_passages(conn, test_code, direction)

    def explain_with_ai(payload: dict[str, Any]) -> ExplanationOut:
        return call_validated(
            ctx.pool,
            job.id,
            "explain",
            EXPLAIN_PROMPT_VERSION,
            ExplanationOut,
            lambda hint: ctx.provider.explain(payload, hint),
            ctx.provider.name,
            ctx.settings.anthropic_model,
        )

    records = build_explanations(rows, person, lookup, explain_with_ai)

    with ctx.pool.connection() as conn, conn.transaction():
        locked = _report(conn, job.report_id, lock=True)
        if locked is None or locked["status"] != "explaining":
            mark_done(conn, job)
            return
        for row in rows:
            test = row.normalized.test
            conn.execute(
                """UPDATE test_results SET test_code = %s, display_name = %s, value_num = %s, ref_low = %s,
                                           ref_high = %s, flag = %s WHERE id = %s""",
                (
                    test.code if test else None,
                    test.display_name if test else None,
                    row.normalized.value_num,
                    row.normalized.ref_low,
                    row.normalized.ref_high,
                    row.flag,
                    row.id,
                ),
            )
        conn.execute("DELETE FROM explanations WHERE report_id = %s", (job.report_id,))
        for record in records:
            _insert_explanation(conn, job.report_id, record)
        conn.execute("UPDATE reports SET status = 'explained' WHERE id = %s", (job.report_id,))
        mark_done(conn, job)


def _float_pair(low: Any, high: Any) -> tuple[float | None, float | None] | None:
    """Turn stored numeric columns into floats; None when both are empty."""
    if low is None and high is None:
        return None
    return (None if low is None else float(low), None if high is None else float(high))


def _insert_explanation(conn: DictConnection, report_id: UUID, record: ExplanationRecord) -> None:
    """Insert one explanation row."""
    conn.execute(
        """INSERT INTO explanations (report_id, test_result_id, kind, flag, title, body, tips, doctor_questions,
                                     see_doctor, sources, generated_by)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (
            report_id,
            record.test_result_id,
            record.kind,
            record.flag,
            record.title,
            record.body,
            Jsonb(record.tips),
            Jsonb(record.doctor_questions),
            record.see_doctor,
            Jsonb(record.sources),
            record.generated_by,
        ),
    )


__all__ = ["Context", "PermanentJobError", "handle_explain", "handle_parse"]
