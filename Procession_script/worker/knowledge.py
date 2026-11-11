"""Fetches reviewed knowledge-base passages. Unreviewed entries are never returned."""

from dataclasses import dataclass, field
from typing import Literal
from uuid import UUID

from worker.db import DictConnection

Direction = Literal["low", "high"]


@dataclass(frozen=True)
class Passage:
    """One reviewed entry, at its latest version."""

    id: UUID
    test_code: str
    direction: str
    title: str
    content: str
    source_name: str
    source_url: str
    version: int
    tips: list[str] = field(default_factory=list)


def find_passages(conn: DictConnection, test_code: str, direction: Direction) -> list[Passage]:
    """Latest reviewed entry for the direction, then the test's general entry.

    Args:
        conn: DictConnection.
        test_code: Catalog code, e.g. "hemoglobin".
        direction: "low" or "high".

    Returns:
        Zero, one or two passages, the direction-specific one first.

    """
    rows = conn.execute(
        """SELECT DISTINCT ON (direction) id, test_code, direction, title, content, tips, source_name, source_url, version
             FROM kb_entries
            WHERE test_code = %s AND direction IN (%s, 'general')
              AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
            ORDER BY direction, version DESC""",
        (test_code, direction),
    ).fetchall()
    passages = [Passage(**row) for row in rows]
    return sorted(passages, key=lambda p: p.direction == "general")
