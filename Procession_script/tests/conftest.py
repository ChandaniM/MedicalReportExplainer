import os
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import dict_row

MIGRATIONS = Path(__file__).resolve().parents[1] / "db" / "migrations"
if not MIGRATIONS.exists():
    MIGRATIONS = Path(__file__).resolve().parents[2] / "db" / "migrations"


@pytest.fixture(scope="session")
def database_url():
    """A fresh, migrated database for worker tests. Skipped when TEST_DATABASE_URL is not set."""
    base = os.environ.get("TEST_DATABASE_URL")
    if not base:
        pytest.skip("TEST_DATABASE_URL not set")
    name = "medreport_worker_test"
    admin_url = base.rsplit("/", 1)[0] + "/postgres"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        admin.execute(f'CREATE DATABASE "{name}"')
    url = base.rsplit("/", 1)[0] + f"/{name}"
    with psycopg.connect(url, autocommit=True) as conn:
        for sql_file in sorted(MIGRATIONS.glob("*.sql")):
            conn.execute(sql_file.read_text())
    return url


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url, row_factory=dict_row) as connection:
        connection.execute("TRUNCATE ai_calls, jobs, explanations, test_results, reports, kb_entries, users CASCADE")
        connection.commit()
        yield connection


def seed_report(conn, status="parsing", sex="male", dob="1985-06-01"):
    user = conn.execute(
        """INSERT INTO users (email, password_hash, name, sex, date_of_birth, consent_at)
           VALUES (gen_random_uuid()::text || '@x.test', 'h', 'U', %s, %s, now()) RETURNING id""",
        (sex, dob),
    ).fetchone()
    report = conn.execute(
        """INSERT INTO reports (id, user_id, status, file_key, file_mime)
           VALUES (gen_random_uuid(), %s, %s, 'reports/u/r.pdf', 'application/pdf') RETURNING id""",
        (user["id"], status),
    ).fetchone()
    conn.commit()
    return report["id"]
