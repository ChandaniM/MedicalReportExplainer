"""Pydantic models for everything the AI returns. Outputs are validated here, never trusted.

`Extraction` mirrors shared/extraction.schema.json; tests/test_schemas.py keeps them in sync.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

MAX_TESTS = 200
MAX_TIPS = 4
MAX_QUESTIONS = 4
MAX_BODY_CHARS = 1200
MAX_LINE_CHARS = 240


class ExtractedTest(BaseModel):
    """One row as printed on the report."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    value: str = Field(max_length=60)
    unit: str = Field(max_length=40)
    ref_range_text: str = Field(max_length=120)
    ref_low: float | None
    ref_high: float | None
    flag_on_report: str | None = Field(max_length=20)
    page: int | None = Field(ge=1)
    confidence: float = Field(ge=0, le=1)


class Extraction(BaseModel):
    """The whole report: lab name, date, and the tests."""

    model_config = ConfigDict(extra="forbid")

    lab_name: str | None = Field(max_length=200)
    report_date: str | None = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    tests: list[ExtractedTest] = Field(max_length=MAX_TESTS)


class ExplanationOut(BaseModel):
    """What the AI writes for one out-of-range value."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=MAX_LINE_CHARS)
    body: str = Field(min_length=1, max_length=MAX_BODY_CHARS)
    tips: list[str] = Field(max_length=MAX_TIPS)
    doctor_questions: list[str] = Field(min_length=1, max_length=MAX_QUESTIONS)


# Keywords the structured-output API does not accept; the SDK-side Pydantic check enforces them instead.
_UNSUPPORTED_KEYS = frozenset(
    {
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "multipleOf",
        "minLength",
        "maxLength",
        "pattern",
        "minItems",
        "maxItems",
        "title",
        "default",
    }
)


def api_schema(model: type[BaseModel]) -> dict[str, Any]:
    """Build the JSON schema sent to the API: the model's schema without unsupported constraints.

    Args:
        model: The Pydantic model the response must match.

    Returns:
        A JSON schema safe for `output_config.format`.

    """

    def strip(node: Any) -> Any:
        if isinstance(node, dict):
            return {key: strip(value) for key, value in node.items() if key not in _UNSUPPORTED_KEYS}
        if isinstance(node, list):
            return [strip(item) for item in node]
        return node

    result: dict[str, Any] = strip(model.model_json_schema())
    return result
