import pytest

from worker.safety import find_violations


@pytest.mark.parametrize(
    ("text", "rule"),
    [
        ("Your doctor may suggest metformin.", "medicine"),
        ("Statins can help.", "medicine"),
        ("Take 500 mg each morning.", "dose"),
        ("Take one tablet daily.", "dose"),
        ("Use it twice daily.", "dose"),
        ("You have anaemia.", "diagnosis"),
        ("This means you have diabetes.", "diagnosis"),
        ("You may be diagnosed with it.", "diagnosis"),
    ],
)
def test_blocks(text, rule):
    assert rule in find_violations(text)


@pytest.mark.parametrize(
    "text",
    [
        "Your LDL is 162 mg/dL, above the 100 mg/dL on your report.",
        "Hemoglobin of 9.1 g/dL can be linked to low iron.",
        "Eat more leafy greens and beans.",
        "Ask your doctor whether to re-test in three months.",
    ],
)
def test_allows_safe_text(text):
    assert find_violations(text) == []
