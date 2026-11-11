"""Mock provider for development and tests.

Returns a fixed sample report and passage-based explanations, so the full flow runs
without an API key. Never use in production (`AI_PROVIDER=anthropic` there).
"""

import json
from typing import Any

from worker.providers.base import AIResult

SAMPLE_EXTRACTION: dict[str, Any] = {
    "lab_name": "Sample Diagnostics (mock)",
    "report_date": "2026-11-01",
    "tests": [
        {
            "name": "Haemoglobin",
            "value": "10.2",
            "unit": "g/dL",
            "ref_range_text": "13.0 - 17.0",
            "ref_low": 13.0,
            "ref_high": 17.0,
            "flag_on_report": "L",
            "page": 1,
            "confidence": 0.97,
        },
        {
            "name": "MCV",
            "value": "72",
            "unit": "fL",
            "ref_range_text": "80 - 100",
            "ref_low": 80.0,
            "ref_high": 100.0,
            "flag_on_report": "L",
            "page": 1,
            "confidence": 0.95,
        },
        {
            "name": "Platelet Count",
            "value": "2.1",
            "unit": "lakhs/cmm",
            "ref_range_text": "1.5 - 4.5",
            "ref_low": 1.5,
            "ref_high": 4.5,
            "flag_on_report": None,
            "page": 1,
            "confidence": 0.9,
        },
        {
            "name": "LDL Cholesterol",
            "value": "162",
            "unit": "mg/dL",
            "ref_range_text": "< 100",
            "ref_low": None,
            "ref_high": 100.0,
            "flag_on_report": "H",
            "page": 2,
            "confidence": 0.96,
        },
        {
            "name": "HDL Cholesterol",
            "value": "52",
            "unit": "mg/dL",
            "ref_range_text": "> 40",
            "ref_low": 40.0,
            "ref_high": None,
            "flag_on_report": None,
            "page": 2,
            "confidence": 0.96,
        },
        {
            "name": "Serum Potassium",
            "value": "2.4",
            "unit": "mmol/L",
            "ref_range_text": "3.5 - 5.1",
            "ref_low": 3.5,
            "ref_high": 5.1,
            "flag_on_report": "L",
            "page": 2,
            "confidence": 0.93,
        },
        {
            "name": "TSH",
            "value": "2.1",
            "unit": "µIU/mL",
            "ref_range_text": "0.4 - 4.0",
            "ref_low": 0.4,
            "ref_high": 4.0,
            "flag_on_report": None,
            "page": 3,
            "confidence": 0.95,
        },
        {
            "name": "Vitamin B12",
            "value": "180",
            "unit": "pg/mL",
            "ref_range_text": "200 - 900",
            "ref_low": 200.0,
            "ref_high": 900.0,
            "flag_on_report": "L",
            "page": 3,
            "confidence": 0.6,
        },
    ],
}


class MockProvider:
    """Deterministic stand-in for the real model."""

    name = "mock"

    def extract(self, file_bytes: bytes, mime: str, repair_hint: str | None = None) -> AIResult:
        """Ignore the file and return the sample report."""
        return AIResult(json.dumps(SAMPLE_EXTRACTION), self.name, "mock", None, None)

    def explain(self, payload: dict[str, Any], repair_hint: str | None = None) -> AIResult:
        """Build an explanation from the first reviewed passage."""
        passage = payload["passages"][0]
        test = payload["test"]["name"]
        direction = "lower" if payload["test"]["direction"] == "low" else "higher"
        out = {
            "title": f"Your {test} is {direction} than the range on your report",
            "body": f"{passage['content']} (Sample text from the mock provider.)",
            "tips": list(passage.get("tips", []))[:3],
            "doctor_questions": [f"What could explain my {test} result?", "Should this be re-checked, and when?"],
        }
        return AIResult(json.dumps(out), self.name, "mock", None, None)
