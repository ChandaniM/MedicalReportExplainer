"""Labels each value critical_low / low / normal / high / critical_high / unknown.

Plain code with no AI and no database, so every rule has a unit test. Order:
critical limits first (catalog), then the range printed on the report, then the
catalog's fallback range for the user's sex.
"""

from typing import Literal

from worker.catalog import TestDef
from worker.normalize import Normalized

Flag = Literal["critical_low", "low", "normal", "high", "critical_high", "unknown"]
SeeDoctor = Literal["none", "routine", "soon", "urgent"]
Sex = Literal["male", "female", "other"]

OUT_OF_RANGE: frozenset[Flag] = frozenset({"low", "high"})
CRITICAL: frozenset[Flag] = frozenset({"critical_low", "critical_high"})
# This many out-of-range values in one panel raises "routine" to "soon".
PANEL_SOON_THRESHOLD = 3


def fallback_range(test: TestDef, sex: Sex | None) -> tuple[float | None, float | None] | None:
    """Return the catalog range for a sex.

    With no sex (or "other"), use the widest envelope across sexes, to avoid false flags.
    """
    if sex in ("male", "female") and sex in test.ranges:
        return test.ranges[sex]
    if "any" in test.ranges:
        return test.ranges["any"]
    sexed = [r for key, r in test.ranges.items() if key in ("male", "female")]
    if not sexed:
        return None
    lows = [low for low, _ in sexed]
    highs = [high for _, high in sexed]
    low = None if any(v is None for v in lows) else min(v for v in lows if v is not None)
    high = None if any(v is None for v in highs) else max(v for v in highs if v is not None)
    return (low, high)


def _compare(value: float, low: float | None, high: float | None) -> Flag:
    """Compare a value against an inclusive range."""
    if low is not None and value < low:
        return "low"
    if high is not None and value > high:
        return "high"
    return "normal"


def classify(row: Normalized, sex: Sex | None) -> Flag:
    """Assign a flag to one normalised row.

    Args:
        row: The normalised row.
        sex: The user's sex, for the fallback range.

    Returns:
        The flag. "unknown" when there is no number or no range to compare against.

    """
    value = row.value_num
    if value is None:
        return "unknown"

    test = row.test
    if test is not None and row.unit_is_canonical:
        if test.critical_low is not None and value < test.critical_low:
            return "critical_low"
        if test.critical_high is not None and value > test.critical_high:
            return "critical_high"

    if row.ref_low is not None or row.ref_high is not None:
        return _compare(value, row.ref_low, row.ref_high)

    if test is not None and row.unit_is_canonical:
        catalog_range = fallback_range(test, sex)
        if catalog_range is not None:
            return _compare(value, *catalog_range)
    return "unknown"


def see_doctor(flag: Flag, out_of_range_in_panel: int) -> SeeDoctor:
    """How strongly to suggest a doctor. The worker decides this, never the AI.

    Args:
        flag: The row's flag.
        out_of_range_in_panel: How many low/high values share this row's panel.

    Returns:
        none, routine, soon or urgent.

    """
    if flag in CRITICAL:
        return "urgent"
    if flag in OUT_OF_RANGE:
        return "soon" if out_of_range_in_panel >= PANEL_SOON_THRESHOLD else "routine"
    if flag == "normal":
        return "none"
    return "routine"
