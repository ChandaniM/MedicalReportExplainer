from uuid import uuid4

import pytest

from worker.explain import Person, Row, build_explanations, explain_row
from worker.knowledge import Passage
from worker.normalize import normalize_row
from worker.providers.base import AIRefusedError
from worker.rules import classify
from worker.schemas import ExplanationOut

ADULT = Person(sex="male", age=40)
PASSAGE = Passage(
    uuid4(),
    "ldl",
    "high",
    "High LDL",
    "Reviewed text about high LDL.",
    "MedlinePlus",
    "https://medlineplus.gov/ldl",
    2,
    ["Choose foods lower in saturated fat"],
)
GOOD = ExplanationOut(
    title="Your LDL is higher than the range",
    body="LDL can be linked to diet and family history.",
    tips=["Walk most days"],
    doctor_questions=["Should I re-test?"],
)


def make_row(name, value, unit, ref, sex="male"):
    norm = normalize_row(name, value, unit, ref)
    return Row(uuid4(), name, value, unit, ref, norm, classify(norm, sex))


class FakeAI:
    def __init__(self, result=GOOD, error=None):
        self.calls = []
        self.result, self.error = result, error

    def __call__(self, payload):
        self.calls.append(payload)
        if self.error:
            raise self.error
        return self.result


def passages(_code, _direction):
    return [PASSAGE]


def no_passages(_code, _direction):
    return []


def test_normal_and_unknown_use_fixed_lines_without_ai():
    ai = FakeAI()
    normal = explain_row(make_row("LDL", "80", "mg/dL", "< 100"), ADULT, "none", passages, ai)
    unsupported = explain_row(make_row("Vitamin B12", "Trace", "", ""), ADULT, "routine", passages, ai)
    assert (normal.body, normal.generated_by) == ("Within the normal range.", "template")
    assert "don't explain this test yet" in unsupported.body
    assert ai.calls == []


def test_critical_values_never_reach_the_ai_and_get_no_tips():
    ai = FakeAI()
    record = explain_row(make_row("Potassium", "2.1", "mmol/L", "3.5 - 5.1"), ADULT, "urgent", passages, ai)
    assert record.flag == "critical_low"
    assert record.body == "This value is far outside the usual range. Please contact a doctor today."
    assert record.tips == [] and ai.calls == []


def test_ai_writes_from_passages_and_cites_them():
    ai = FakeAI()
    record = explain_row(make_row("LDL", "162", "mg/dL", "< 100"), ADULT, "routine", passages, ai)
    assert record.generated_by == "ai"
    assert record.sources == [
        {"name": "MedlinePlus", "url": "https://medlineplus.gov/ldl", "kb_entry_id": str(PASSAGE.id), "version": 2}
    ]
    payload = ai.calls[0]
    assert payload["person"] == {"age_band": "40-59", "sex": "male"}
    assert payload["passages"][0]["content"] == PASSAGE.content


@pytest.mark.parametrize(
    "ai",
    [
        FakeAI(result=GOOD.model_copy(update={"tips": ["Take 10 mg of atorvastatin"]})),
        FakeAI(result=GOOD.model_copy(update={"body": "You have high cholesterol disease."})),
        FakeAI(error=AIRefusedError()),
        FakeAI(error=ValueError("bad json")),
    ],
)
def test_unsafe_or_failed_ai_output_falls_back_to_reviewed_text(ai):
    record = explain_row(make_row("LDL", "162", "mg/dL", "< 100"), ADULT, "routine", passages, ai)
    assert record.generated_by == "template"
    assert record.body == PASSAGE.content
    assert record.tips == PASSAGE.tips


def test_no_reviewed_passage_means_no_ai_call():
    ai = FakeAI()
    record = explain_row(make_row("LDL", "162", "mg/dL", "< 100"), ADULT, "routine", no_passages, ai)
    assert "don't have reviewed information" in record.body
    assert ai.calls == []


def test_minors_get_values_and_flags_only():
    ai = FakeAI()
    record = explain_row(make_row("LDL", "162", "mg/dL", "< 100"), Person("female", 15), "routine", passages, ai)
    assert "under 18" in record.body and record.tips == [] and ai.calls == []


def test_summary_first_and_three_in_a_panel_means_soon():
    rows = [
        make_row("Hemoglobin", "9", "g/dL", "13 - 17"),
        make_row("MCV", "70", "fL", "80 - 100"),
        make_row("MCH", "20", "pg", "27 - 33"),
        make_row("LDL", "80", "mg/dL", "< 100"),
    ]
    records = build_explanations(rows, ADULT, no_passages, FakeAI())
    summary, *tests = records
    assert summary.kind == "summary" and summary.test_result_id is None
    assert summary.title == "3 of 4 values need attention"
    assert [r.see_doctor for r in tests] == ["soon", "soon", "soon", "none"]
    assert summary.see_doctor == "soon"
