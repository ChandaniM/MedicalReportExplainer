"""Database connection pool. The worker reads and writes only the columns the design allows."""

from typing import TypeAlias

from psycopg import Connection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import ConnectionPool

DictConnection: TypeAlias = Connection[DictRow]
Pool: TypeAlias = ConnectionPool[DictConnection]


def create_pool(database_url: str) -> Pool:
    """Open a small pool; one job runs at a time, plus one connection for logging AI calls."""
    pool: Pool = ConnectionPool(
        database_url,
        connection_class=DictConnection,
        min_size=1,
        max_size=3,
        kwargs={"row_factory": dict_row},
        check=ConnectionPool.check_connection,
        open=False,
    )
    pool.open(wait=True, timeout=30)
    return pool
