"""Blocks AI text that names medicines, gives doses, or sounds like a diagnosis.

A blocked output is replaced by the reviewed passage text; it is never shown.
"""

import re

# Common drug and supplement names. Matching is whole-word and case-insensitive.
DRUG_NAMES = (
    "metformin",
    "glimepiride",
    "gliclazide",
    "sitagliptin",
    "insulin",
    "atorvastatin",
    "rosuvastatin",
    "simvastatin",
    "statin",
    "statins",
    "fenofibrate",
    "ezetimibe",
    "levothyroxine",
    "thyroxine tablet",
    "carbimazole",
    "methimazole",
    "aspirin",
    "clopidogrel",
    "warfarin",
    "heparin",
    "paracetamol",
    "acetaminophen",
    "ibuprofen",
    "diclofenac",
    "amlodipine",
    "telmisartan",
    "losartan",
    "ramipril",
    "furosemide",
    "spironolactone",
    "allopurinol",
    "febuxostat",
    "prednisolone",
    "prednisone",
    "omeprazole",
    "pantoprazole",
    "antibiotic",
    "antibiotics",
    "amoxicillin",
    "azithromycin",
    "ferrous sulfate",
    "ferrous sulphate",
    "folic acid tablet",
    "vitamin d3 60000",
    "cholecalciferol",
    "methylcobalamin",
    "potassium chloride",
    "erythropoietin",
)

_DRUG_PATTERN = re.compile(r"\b(?:" + "|".join(re.escape(name) for name in DRUG_NAMES) + r")\b", re.IGNORECASE)

# Doses: a number with a dose unit that is not a lab unit (so "162 mg/dL" is fine), plus dosing words.
_DOSE_PATTERN = re.compile(
    r"\b\d+(?:\.\d+)?\s?(?:mg|mcg|µg|ug|g|iu|units?|ml)\b(?!\s*/)"
    r"|\b(?:tablets?|capsules?|pills?|injections?|sachets?|dosage|doses?)\b"
    r"|\b(?:once|twice|thrice|three times)\s+(?:a\s+)?(?:daily|day|weekly|week)\b"
    r"|\b(?:od|bd|tds|bid|tid|qid)\b",
    re.IGNORECASE,
)

_DIAGNOSIS_PATTERN = re.compile(
    r"\byou (?:have|are suffering from|suffer from|are diagnosed)\b"
    r"|\bdiagnos(?:ed|is|e)\b"
    r"|\bthis (?:confirms|proves|means you have)\b"
    r"|\byou(?:'ve| have) got\b",
    re.IGNORECASE,
)


def find_violations(*texts: str) -> list[str]:
    """Return the names of the rules the texts break (empty when safe).

    Args:
        texts: Every user-visible string from one AI output.

    Returns:
        Rule names such as "medicine", "dose" or "diagnosis".

    """
    joined = "\n".join(texts)
    violations = []
    if _DRUG_PATTERN.search(joined):
        violations.append("medicine")
    if _DOSE_PATTERN.search(joined):
        violations.append("dose")
    if _DIAGNOSIS_PATTERN.search(joined):
        violations.append("diagnosis")
    return violations
