import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from worker.schemas import ExplanationOut, Extraction, api_schema

SHARED_SCHEMA = Path(__file__).resolve().parents[1] / "shared" / "extraction.schema.json"
if not SHARED_SCHEMA.exists():  # running from the repo instead of the image
    SHARED_SCHEMA = Path(__file__).resolve().parents[2] / "shared" / "extraction.schema.json"


def test_extraction_model_matches_the_shared_schema():
    shared = json.loads(SHARED_SCHEMA.read_text())
    ours = Extraction.model_json_schema()
    assert set(ours["properties"]) == set(shared["properties"])
    assert set(ours["required"]) == set(shared["required"])
    row = ours["$defs"]["ExtractedTest"]
    shared_row = shared["properties"]["tests"]["items"]
    assert set(row["properties"]) == set(shared_row["properties"])
    assert set(row["required"]) == set(shared_row["required"])


def test_api_schema_drops_unsupported_constraints_and_keeps_strict_objects():
    schema = json.dumps(api_schema(Extraction))
    for key in ('"maxLength"', '"minLength"', '"minimum"', '"maximum"', '"pattern"', '"maxItems"'):
        assert key not in schema
    assert '"additionalProperties": false' in schema


def test_client_side_validation_still_enforces_constraints():
    with pytest.raises(ValidationError):
        Extraction.model_validate({"lab_name": None, "report_date": "11/01/2026", "tests": []})
    with pytest.raises(ValidationError):
        ExplanationOut.model_validate({"title": "t", "body": "b", "tips": ["a"] * 5, "doctor_questions": ["q"]})
