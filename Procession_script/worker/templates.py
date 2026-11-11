"""Fixed wording used instead of AI text. Critical-value wording must be clinician-approved.

CLINICAL SIGN-OFF REQUIRED for CRITICAL_* text before launch.
"""

DISCLAIMER = "This is general information, not medical advice. Please discuss your results with a doctor."

NORMAL_BODY = "Within the normal range."

UNKNOWN_TITLE = "We can't interpret this value yet"
UNKNOWN_BODY = "We can't interpret this value yet. Ask your doctor about it."

NOT_SUPPORTED_BODY = "We don't explain this test yet. Ask your doctor about it."

NO_REVIEWED_INFO_BODY = (
    "This value is {direction} compared with the range on your report. We don't have reviewed "
    "information about it yet, so please ask your doctor what it means for you."
)

CRITICAL_TITLE = "Please contact a doctor today"
CRITICAL_BODY = "This value is far outside the usual range. Please contact a doctor today."

MINOR_BODY = (
    "This value is {direction} compared with the range on your report. Results for people under 18 "
    "need a doctor's view, so please discuss it with a doctor."
)

GENERIC_QUESTIONS = (
    "What could explain my {test} result?",
    "Do I need any follow-up tests for {test}?",
)

DIRECTION_WORDS = {"low": "lower", "high": "higher", "critical_low": "much lower", "critical_high": "much higher"}


def summary(flag_counts: dict[str, int], flagged_names: list[str], critical_names: list[str]) -> tuple[str, str]:
    """Build the summary card from counts. No AI.

    Args:
        flag_counts: How many tests got each flag.
        flagged_names: Names of low/high tests.
        critical_names: Names of critical tests.

    Returns:
        (title, body)

    """
    total = sum(flag_counts.values())
    if critical_names:
        title = "Some results need a doctor today"
    elif flagged_names:
        title = f"{len(flagged_names)} of {total} values need attention"
    else:
        title = "Your values are within their ranges"

    parts = []
    if critical_names:
        parts.append(f"Please contact a doctor today about: {', '.join(critical_names)}.")
    if flagged_names:
        parts.append(f"Outside the range on your report: {', '.join(flagged_names)}.")
    normal = flag_counts.get("normal", 0)
    if normal:
        parts.append(f"{normal} {'value is' if normal == 1 else 'values are'} within range.")
    unknown = flag_counts.get("unknown", 0)
    if unknown:
        parts.append(f"{unknown} could not be compared with a range.")
    parts.append(DISCLAIMER)
    return title, " ".join(parts)
