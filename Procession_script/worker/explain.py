"""Build the explanation rows for a confirmed report, following the medical safety table.

normal -> fixed line; unknown/unsupported -> fixed line; critical -> clinician template, no AI;
low/high -> AI writes from reviewed passages only, then the safety check; a failed check or a
refusal falls back to the passage text. Under-18s get values and flags only, no tips.
"""

from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal
from uuid import UUID

from worker import templates
from worker.knowledge import Direction, Passage
from worker.normalize import Normalized
from worker.rules import CRITICAL, OUT_OF_RANGE, Flag, SeeDoctor, Sex, see_doctor
from worker.safety import find_violations
from worker.schemas import ExplanationOut

UNKNOWN_PANEL = "Other"
MAX_FALLBACK_TIPS = 4


@dataclass(frozen=True)
class Row:
    """A confirmed test row with its normalisation and flag."""

    id: UUID
    name: str
    value_text: str
    unit: str
    ref_text: str
    normalized: Normalized
    flag: Flag

    @property
    def display_name(self) -> str:
        """Catalog name when matched, otherwise the printed name."""
        return self.normalized.test.display_name if self.normalized.test else self.name

    @property
    def panel(self) -> str:
        """Catalog panel, or "Other"."""
        return self.normalized.test.panel if self.normalized.test else UNKNOWN_PANEL


@dataclass(frozen=True)
class Person:
    """What the explanation may know about the user."""

    sex: Sex | None
    age: int | None

    @property
    def is_minor(self) -> bool:
        """Under 18: values and flags only, no tips."""
        return self.age is not None and self.age < 18

    @property
    def age_band(self) -> str | None:
        """A coarse age band; the exact age is never sent to the AI."""
        if self.age is None:
            return None
        if self.age < 18:
            return "under 18"
        if self.age < 40:
            return "18-39"
        if self.age < 60:
            return "40-59"
        return "60+"


@dataclass
class ExplanationRecord:
    """One row for the explanations table."""

    test_result_id: UUID | None
    kind: Literal["test", "summary"]
    flag: Flag | None
    title: str
    body: str
    see_doctor: SeeDoctor
    generated_by: Literal["ai", "template"]
    tips: list[str] = field(default_factory=list)
    doctor_questions: list[str] = field(default_factory=list)
    sources: list[dict[str, Any]] = field(default_factory=list)


FindPassages = Callable[[str, Direction], list[Passage]]
ExplainWithAI = Callable[[dict[str, Any]], ExplanationOut]


def _sources(passages: list[Passage]) -> list[dict[str, Any]]:
    """Source list with the entry id and version used, so old explanations stay auditable."""
    return [
        {"name": p.source_name, "url": p.source_url, "kb_entry_id": str(p.id), "version": p.version} for p in passages
    ]


def _questions(row: Row) -> list[str]:
    """Return the fixed questions for the doctor."""
    return [q.format(test=row.display_name) for q in templates.GENERIC_QUESTIONS]


def _from_passages(row: Row, passages: list[Passage], level: SeeDoctor) -> ExplanationRecord:
    """Fallback built only from reviewed passage text."""
    first = passages[0]
    tips = [tip for p in passages for tip in p.tips][:MAX_FALLBACK_TIPS]
    return ExplanationRecord(
        row.id,
        "test",
        row.flag,
        first.title,
        first.content,
        level,
        "template",
        tips=tips,
        doctor_questions=_questions(row),
        sources=_sources(passages),
    )


def explain_row(
    row: Row,
    person: Person,
    level: SeeDoctor,
    find_passages: FindPassages,
    explain_with_ai: ExplainWithAI,
) -> ExplanationRecord:
    """Explain one row according to its flag.

    Args:
        row: The flagged row.
        person: Sex and age.
        level: see_doctor, decided by the rules module.
        find_passages: Reviewed-passage lookup.
        explain_with_ai: Validated AI call; may raise on refusal or invalid output.

    Returns:
        The explanation record.

    """
    name = row.display_name
    if row.flag == "normal":
        return ExplanationRecord(row.id, "test", row.flag, name, templates.NORMAL_BODY, level, "template")
    if row.flag in CRITICAL:
        return ExplanationRecord(
            row.id,
            "test",
            row.flag,
            templates.CRITICAL_TITLE,
            templates.CRITICAL_BODY,
            level,
            "template",
            doctor_questions=_questions(row),
        )
    if row.flag == "unknown" or row.normalized.test is None:
        body = templates.UNKNOWN_BODY if row.normalized.test else templates.NOT_SUPPORTED_BODY
        return ExplanationRecord(row.id, "test", row.flag, name, body, level, "template")

    direction: Direction = "low" if row.flag == "low" else "high"
    direction_word = templates.DIRECTION_WORDS[row.flag]
    if person.is_minor:
        body = templates.MINOR_BODY.format(direction=direction_word)
        return ExplanationRecord(
            row.id, "test", row.flag, name, body, level, "template", doctor_questions=_questions(row)
        )

    passages = find_passages(row.normalized.test.code, direction)
    if not passages:
        body = templates.NO_REVIEWED_INFO_BODY.format(direction=direction_word)
        return ExplanationRecord(
            row.id, "test", row.flag, name, body, level, "template", doctor_questions=_questions(row)
        )

    payload = {
        "test": {
            "name": name,
            "value": row.value_text,
            "unit": row.unit,
            "reference_range": row.ref_text,
            "direction": direction,
        },
        "person": {"age_band": person.age_band, "sex": person.sex},
        "passages": [{"title": p.title, "content": p.content, "tips": p.tips} for p in passages],
    }
    try:
        out = explain_with_ai(payload)
    except Exception:  # noqa: BLE001 - refusal or invalid output: the reviewed text is the safe answer
        return _from_passages(row, passages, level)

    if find_violations(out.title, out.body, *out.tips, *out.doctor_questions):
        return _from_passages(row, passages, level)
    return ExplanationRecord(
        row.id,
        "test",
        row.flag,
        out.title,
        out.body,
        level,
        "ai",
        tips=out.tips,
        doctor_questions=out.doctor_questions,
        sources=_sources(passages),
    )


def build_explanations(
    rows: list[Row], person: Person, find_passages: FindPassages, explain_with_ai: ExplainWithAI
) -> list[ExplanationRecord]:
    """Explain every row and add the summary card.

    Args:
        rows: Confirmed, flagged rows in report order.
        person: Sex and age.
        find_passages: Reviewed-passage lookup.
        explain_with_ai: Validated AI call.

    Returns:
        The summary record first, then one record per row.

    """
    out_of_range_per_panel = Counter(row.panel for row in rows if row.flag in OUT_OF_RANGE)
    records = [
        explain_row(
            row, person, see_doctor(row.flag, out_of_range_per_panel[row.panel]), find_passages, explain_with_ai
        )
        for row in rows
    ]

    counts: Counter[str] = Counter(row.flag for row in rows)
    flagged = [row.display_name for row in rows if row.flag in OUT_OF_RANGE]
    critical = [row.display_name for row in rows if row.flag in CRITICAL]
    title, body = templates.summary(dict(counts), flagged, critical)
    levels = [record.see_doctor for record in records]
    order: list[SeeDoctor] = ["none", "routine", "soon", "urgent"]
    summary_level = max(levels, key=order.index) if levels else "none"
    summary_questions = [q for record in records if record.flag in OUT_OF_RANGE for q in record.doctor_questions[:1]]
    summary = ExplanationRecord(
        None, "summary", None, title, body, summary_level, "template", doctor_questions=summary_questions
    )
    return [summary, *records]
