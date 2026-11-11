import pytest

from worker.normalize import find_test, name_key, normalize_row, parse_number, parse_range


@pytest.mark.parametrize(
    ("printed", "code"),
    [
        ("Haemoglobin", "hemoglobin"),
        ("HB", "hemoglobin"),
        ("S. Creatinine", "creatinine"),
        ("SGPT (ALT)", "alt"),
        ("T.L.C.", None),
        ("Total Leucocyte Count", "wbc"),
        ("LDL-Cholesterol", "ldl"),
        ("Vitamin B12", None),
    ],
)
def test_find_test_matches_aliases(printed, code):
    found = find_test(printed)
    assert (found.code if found else None) == code


def test_name_key_strips_punctuation_and_case():
    assert name_key("  S. Creatinine ") == "s creatinine"


@pytest.mark.parametrize(
    ("text", "value"),
    [
        ("10.2", 10.2),
        ("1,50,000", 150000.0),
        (" 7 ", 7.0),
        ("<0.5", None),
        ("Reactive", None),
        ("", None),
        ("10.2 H", None),
    ],
)
def test_parse_number(text, value):
    assert parse_number(text) == value


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("13.0 - 17.0", (13.0, 17.0)),
        ("13-17", (13.0, 17.0)),
        ("13 to 17", (13.0, 17.0)),
        ("< 200", (None, 200.0)),
        ("<=5", (None, 5.0)),
        ("Up to 40", (None, 40.0)),
        ("> 40", (40.0, None)),
        ("Negative", None),
        ("17 - 13", None),
    ],
)
def test_parse_range(text, expected):
    assert parse_range(text) == expected


def test_canonical_unit_keeps_numbers():
    row = normalize_row("Hemoglobin", "10.2", "g/dL", "13 - 17")
    assert (row.value_num, row.ref_low, row.ref_high, row.unit_is_canonical) == (10.2, 13.0, 17.0, True)


def test_converts_known_units_to_canonical():
    row = normalize_row("Creatinine", "88.4", "µmol/L", "53 - 115")
    assert row.unit_is_canonical
    assert row.value_num == pytest.approx(1.0)
    assert row.ref_low == pytest.approx(0.5995, abs=1e-3)

    platelets = normalize_row("Platelet Count", "2.1", "lakhs/cmm", "1.5 - 4.5")
    assert platelets.value_num == pytest.approx(210.0)
    assert (platelets.ref_low, platelets.ref_high) == (pytest.approx(150.0), pytest.approx(450.0))


def test_unknown_unit_is_not_canonical():
    row = normalize_row("Hemoglobin", "102", "weird-unit", "130 - 170")
    assert not row.unit_is_canonical
    assert (row.value_num, row.ref_low) == (102.0, 130.0)


def test_falls_back_to_ai_range_only_when_text_is_unparseable():
    assert normalize_row("LDL", "120", "mg/dL", "see note", (None, 100.0)).ref_high == 100.0
    assert normalize_row("LDL", "120", "mg/dL", "< 130", (None, 100.0)).ref_high == 130.0


def test_unsupported_test_keeps_numbers():
    row = normalize_row("Vitamin B12", "180", "pg/mL", "200 - 900")
    assert row.test is None
    assert (row.value_num, row.ref_low, row.ref_high) == (180.0, 200.0, 900.0)
