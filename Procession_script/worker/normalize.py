"""Maps printed test names to catalog codes, parses numbers and ranges, converts units.

value_text, unit and ref_text always stay exactly as printed (that is what the user sees).
value_num, ref_low and ref_high are numbers in the catalog's canonical unit when the unit
is known, otherwise in the printed unit with `unit_is_canonical = False`.
"""

import re
from dataclasses import dataclass

from worker.catalog import TESTS, TestDef

_NON_ALNUM = re.compile(r"[^a-z0-9+\- ]+")
_SPACES = re.compile(r"\s+")
_NUMBER = re.compile(r"^[+-]?\d+(?:\.\d+)?$")
_BETWEEN = re.compile(r"^(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?\d+(?:\.\d+)?)$")
_UPPER = re.compile(r"^(?:<=?|≤|up\s*to|upto|less\s+than|below)\s*(\d+(?:\.\d+)?)$")
_LOWER = re.compile(r"^(?:>=?|≥|more\s+than|greater\s+than|above)\s*(\d+(?:\.\d+)?)$")


def name_key(name: str) -> str:
    """Lower-case a test name, drop punctuation and collapse spaces, for alias matching."""
    cleaned = _NON_ALNUM.sub(" ", name.lower().replace("-", " "))
    return _SPACES.sub(" ", cleaned).strip()


def unit_key(unit: str) -> str:
    """Normalise a unit for comparison: lower-case, no spaces, µ/μ/mc written as u."""
    key = unit.lower().replace(" ", "").replace("µ", "u").replace("μ", "u")
    key = key.replace("mcg", "ug").replace("×", "x").replace("cumm", "cmm").replace("mm3", "cmm")
    return key


def _build_alias_index() -> dict[str, TestDef]:
    """Index every catalog test by its code, display name and aliases."""
    index: dict[str, TestDef] = {}
    for test in TESTS:
        for alias in (test.code.replace("_", " "), test.display_name, *test.aliases):
            index[name_key(alias)] = test
    return index


ALIASES = _build_alias_index()
BY_CODE = {test.code: test for test in TESTS}


def find_test(name: str) -> TestDef | None:
    """Return the catalog test for a printed name, or None when it is not supported yet."""
    return ALIASES.get(name_key(name))


def parse_number(text: str) -> float | None:
    """Parse a plain number such as "10.2" or "1,50,000". Values like "<0.5" or "Reactive" give None."""
    cleaned = text.strip().replace(",", "")
    return float(cleaned) if _NUMBER.match(cleaned) else None


def parse_range(text: str) -> tuple[float | None, float | None] | None:
    """Parse a printed range: "13 - 17", "13.0 to 17.0", "< 200", "up to 5", "> 40".

    Returns (low, high) with None for an open end, or None when the text is not numeric.
    """
    cleaned = text.strip().lower().replace(",", "")
    if match := _BETWEEN.match(cleaned):
        low, high = float(match.group(1)), float(match.group(2))
        return (low, high) if low <= high else None
    if match := _UPPER.match(cleaned):
        return (None, float(match.group(1)))
    if match := _LOWER.match(cleaned):
        return (float(match.group(1)), None)
    return None


@dataclass(frozen=True)
class Normalized:
    """A row after normalisation, ready for the rules engine."""

    test: TestDef | None
    value_num: float | None
    ref_low: float | None
    ref_high: float | None
    unit_is_canonical: bool


def _scale(value: float | None, factor: float) -> float | None:
    """Multiply when there is a value, rounding away float noise."""
    return None if value is None else round(value * factor, 6)


def normalize_row(
    raw_name: str,
    value_text: str,
    unit: str,
    ref_text: str,
    fallback_range: tuple[float | None, float | None] | None = None,
) -> Normalized:
    """Normalise one row.

    Args:
        raw_name: Test name as printed (or typed by the user).
        value_text: Value as printed.
        unit: Unit as printed.
        ref_text: Reference range as printed.
        fallback_range: Numbers the AI read for the range, used only if ref_text can't be parsed.

    Returns:
        The catalog match plus numbers in the canonical unit when the unit is known.

    """
    test = find_test(raw_name)
    value = parse_number(value_text)
    parsed_range = parse_range(ref_text) if ref_text else None
    low, high = parsed_range or fallback_range or (None, None)

    if test is None:
        return Normalized(None, value, low, high, unit_is_canonical=False)

    given = unit_key(unit)
    if given == unit_key(test.unit) or (not unit and value is not None):
        # A missing unit is assumed canonical; the printed range still governs flags.
        return Normalized(test, value, low, high, unit_is_canonical=bool(unit) or not test.conversions)
    factor = next((f for u, f in test.conversions.items() if unit_key(u) == given), None)
    if factor is None:
        return Normalized(test, value, low, high, unit_is_canonical=False)
    return Normalized(test, _scale(value, factor), _scale(low, factor), _scale(high, factor), unit_is_canonical=True)
