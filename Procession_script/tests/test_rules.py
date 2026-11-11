from worker.normalize import normalize_row
from worker.rules import classify, see_doctor


def flag(name, value, unit, ref="", sex=None):
    return classify(normalize_row(name, value, unit, ref), sex)


def test_critical_limits_win_over_the_report_range():
    assert flag("Potassium", "2.4", "mmol/L", "3.5 - 5.1") == "critical_low"
    assert flag("Potassium", "7.0", "mmol/L", "3.5 - 5.1") == "critical_high"
    assert flag("Potassium", "2.4", "mEq/L", "") == "critical_low"


def test_the_report_range_beats_the_catalog():
    assert flag("Hemoglobin", "12.5", "g/dL", "12 - 15", sex="male") == "normal"
    assert flag("LDL", "162", "mg/dL", "< 100") == "high"
    assert flag("HDL", "35", "mg/dL", "> 40") == "low"
    assert flag("Hemoglobin", "13.0", "g/dL", "13 - 17") == "normal"  # bounds are inclusive


def test_catalog_range_by_sex_when_the_report_has_none():
    assert flag("Hemoglobin", "12.5", "g/dL", sex="male") == "low"
    assert flag("Hemoglobin", "12.5", "g/dL", sex="female") == "normal"
    # Unknown sex uses the widest envelope (12.0 - 17.0) to avoid false flags.
    assert flag("Hemoglobin", "12.5", "g/dL") == "normal"
    assert flag("HDL", "45", "mg/dL") == "normal"


def test_unknown_without_a_number_or_any_range():
    assert flag("Hemoglobin", "<5", "g/dL", "13 - 17") == "unknown"
    assert flag("Vitamin B12", "180", "pg/mL") == "unknown"
    assert flag("Urine protein", "Trace", "", "Negative") == "unknown"


def test_unsupported_test_still_compares_with_its_printed_range():
    assert flag("Vitamin B12", "180", "pg/mL", "200 - 900") == "low"


def test_critical_limits_need_a_known_unit():
    # 2.4 in an unknown unit must not be judged against mmol/L limits.
    assert flag("Potassium", "2.4", "odd", "2 - 3") == "normal"


def test_see_doctor_levels():
    assert see_doctor("critical_high", 0) == "urgent"
    assert see_doctor("low", 1) == "routine"
    assert see_doctor("high", 3) == "soon"
    assert see_doctor("normal", 5) == "none"
    assert see_doctor("unknown", 0) == "routine"
