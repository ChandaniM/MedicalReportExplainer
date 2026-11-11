from dataclasses import replace

import psycopg
import pytest
from psycopg.rows import dict_row

from tests.conftest import seed_report
from worker.config import Settings
from worker.db import create_pool
from worker.handlers import Context
from worker.jobs import RETRY_DELAYS, claim, record_failure, requeue_stale
from worker.main import run_job
from worker.providers.mock import MockProvider


class FakeStorage:
    def get(self, key):
        return b"%PDF-1.4 fake"


def enqueue(conn, report_id, job_type="parse", **extra):
    cols = ", ".join(["report_id", "type", *extra])
    marks = ", ".join(["%s"] * (2 + len(extra)))
    row = conn.execute(
        f"INSERT INTO jobs ({cols}) VALUES ({marks}) RETURNING id", (report_id, job_type, *extra.values())
    )
    conn.commit()
    return row.fetchone()["id"]


def test_claim_skips_locked_rows_and_jobs_not_yet_due(conn, database_url):
    first = enqueue(conn, seed_report(conn))
    second = enqueue(conn, seed_report(conn))
    enqueue(conn, seed_report(conn), run_after="2999-01-01")

    with psycopg.connect(database_url, row_factory=dict_row) as other:
        # Another worker holds the first job's row lock mid-claim.
        other.execute("SELECT id FROM jobs WHERE id = %s FOR UPDATE", (first,))
        job = claim(conn, "worker-a")
        assert job is not None and job.id == second
        other.rollback()
    assert claim(conn, "worker-b").id == first
    assert claim(conn, "worker-c") is None


def test_retries_with_backoff_then_fails_the_report(conn):
    report_id = seed_report(conn)
    enqueue(conn, report_id)
    job = claim(conn, "w")
    assert record_failure(conn, job, "TimeoutError", "msg") is True
    row = conn.execute("SELECT status, attempts, run_after - now() AS wait FROM jobs").fetchone()
    assert (row["status"], row["attempts"]) == ("pending", 1)
    assert RETRY_DELAYS[0] - row["wait"] < RETRY_DELAYS[0] / 10

    last = replace(job, attempts=3)
    assert record_failure(conn, last, "TimeoutError", "We couldn't read this file.") is False
    report = conn.execute("SELECT status, failed_step, error_message FROM reports").fetchone()
    assert report == {"status": "failed", "failed_step": "parse", "error_message": "We couldn't read this file."}


def test_non_retryable_failures_fail_at_once(conn):
    enqueue(conn, seed_report(conn))
    job = claim(conn, "w")
    assert record_failure(conn, job, "refused", "msg", retryable=False) is False
    assert conn.execute("SELECT status FROM jobs").fetchone()["status"] == "failed"


def test_requeues_jobs_stuck_in_running(conn):
    enqueue(conn, seed_report(conn))
    claim(conn, "dead-worker")
    conn.execute("UPDATE jobs SET locked_at = now() - interval '11 minutes'")
    conn.commit()
    from datetime import timedelta

    assert requeue_stale(conn, timedelta(minutes=10)) == 1
    assert conn.execute("SELECT status, locked_by FROM jobs").fetchone() == {"status": "pending", "locked_by": None}


@pytest.fixture
def ctx(database_url):
    settings = Settings(database_url=database_url, s3_bucket="b", s3_access_key="a", s3_secret_key="s")
    pool = create_pool(database_url)
    yield Context(pool=pool, storage=FakeStorage(), provider=MockProvider(), settings=settings)
    pool.close()


def test_parse_then_explain_end_to_end_with_the_mock_provider(conn, ctx):
    report_id = seed_report(conn)
    conn.execute(
        """INSERT INTO kb_entries (test_code, direction, title, content, tips, source_name, source_url, reviewed_by, reviewed_at)
           VALUES ('ldl', 'high', 'High LDL', 'LDL can build up in arteries over time.', '["Walk most days"]',
                   'MedlinePlus', 'https://medlineplus.gov/ldl', 'Dr Test', now()),
                  ('hemoglobin', 'low', 'Unreviewed', 'Must never be shown.', '[]', 'X', 'https://x', NULL, NULL)"""
    )
    conn.commit()

    enqueue(conn, report_id, "parse")
    run_job(ctx, ctx.pool, claim(conn, "w"))
    report = conn.execute("SELECT status, lab_name, report_date::text FROM reports").fetchone()
    assert report == {"status": "needs_review", "lab_name": "Sample Diagnostics (mock)", "report_date": "2026-11-01"}
    rows = conn.execute(
        "SELECT raw_name, test_code, value_text, ai_snapshot FROM test_results ORDER BY position"
    ).fetchall()
    assert rows[0]["test_code"] == "hemoglobin" and rows[0]["value_text"] == "10.2"
    assert rows[0]["ai_snapshot"]["name"] == "Haemoglobin"
    assert conn.execute("SELECT count(*) AS n FROM ai_calls WHERE ok").fetchone()["n"] == 1

    # The user confirms (what the API does), then the explain job runs.
    conn.execute("UPDATE reports SET status = 'explaining'")
    conn.commit()
    enqueue(conn, report_id, "explain")
    run_job(ctx, ctx.pool, claim(conn, "w"))

    assert conn.execute("SELECT status FROM reports").fetchone()["status"] == "explained"
    flags = {r["raw_name"]: r["flag"] for r in conn.execute("SELECT raw_name, flag FROM test_results").fetchall()}
    assert flags["Haemoglobin"] == "low"
    assert flags["Serum Potassium"] == "critical_low"
    assert flags["HDL Cholesterol"] == "normal"
    assert flags["Platelet Count"] == "normal"  # 2.1 lakhs/cmm converted to 210 x10^3/uL
    assert flags["Vitamin B12"] == "low"  # not in the catalog, but its printed range still applies

    explanations = conn.execute(
        """SELECT e.kind, e.generated_by, e.see_doctor, e.body, e.sources, t.raw_name
             FROM explanations e LEFT JOIN test_results t ON t.id = e.test_result_id"""
    ).fetchall()
    by_name = {e["raw_name"]: e for e in explanations}
    assert [e for e in explanations if e["kind"] == "summary"][0]["see_doctor"] == "urgent"
    assert by_name["LDL Cholesterol"]["generated_by"] == "ai"
    assert by_name["LDL Cholesterol"]["sources"][0]["name"] == "MedlinePlus"
    assert by_name["Serum Potassium"]["body"].startswith("This value is far outside")
    assert "Must never be shown" not in str(explanations)
    assert conn.execute("SELECT count(*) AS n FROM jobs WHERE status = 'done'").fetchone()["n"] == 2


def test_jobs_for_deleted_or_moved_reports_are_closed_quietly(conn, ctx):
    report_id = seed_report(conn, status="needs_review")
    enqueue(conn, report_id, "parse")
    run_job(ctx, ctx.pool, claim(conn, "w"))
    assert conn.execute("SELECT status FROM jobs").fetchone()["status"] == "done"
    assert conn.execute("SELECT count(*) AS n FROM test_results").fetchone()["n"] == 0
