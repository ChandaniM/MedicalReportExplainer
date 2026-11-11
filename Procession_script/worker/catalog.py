"""Supported tests for the six MVP panels: names, units, fallback ranges, critical limits.

CLINICAL SIGN-OFF REQUIRED. The fallback ranges and especially the critical limits below
are PLACEHOLDERS taken from common adult reference values. A named clinical advisor must
review and approve every number before launch (see the system design, "Open question").
"""

from dataclasses import dataclass, field

# Flip to True only after the clinical advisor signs off on every limit in this file.
CRITICAL_LIMITS_APPROVED = False

Range = tuple[float | None, float | None]


@dataclass(frozen=True)
class TestDef:
    """One supported test. Ranges and limits are in the canonical unit."""

    code: str
    display_name: str
    panel: str
    unit: str
    aliases: tuple[str, ...] = ()
    # Multiply a value in the key unit by the factor to get the canonical unit.
    conversions: dict[str, float] = field(default_factory=dict)
    # Keys: "male", "female", "any".
    ranges: dict[str, Range] = field(default_factory=dict)
    critical_low: float | None = None
    critical_high: float | None = None


CBC = "Complete blood count"
LIPID = "Lipid profile"
KFT = "Kidney function"
LFT = "Liver function"
THYROID = "Thyroid"
DIABETES = "Diabetes"

TESTS: tuple[TestDef, ...] = (
    TestDef(
        "hemoglobin",
        "Hemoglobin",
        CBC,
        "g/dL",
        ("hb", "hgb", "haemoglobin"),
        {"g/l": 0.1},
        {"male": (13.0, 17.0), "female": (12.0, 15.5)},
        critical_low=7.0,
        critical_high=20.0,
    ),
    TestDef(
        "hematocrit",
        "Hematocrit (PCV)",
        CBC,
        "%",
        ("hct", "pcv", "packed cell volume", "haematocrit"),
        ranges={"male": (40.0, 50.0), "female": (36.0, 46.0)},
    ),
    TestDef(
        "rbc",
        "Red blood cell count",
        CBC,
        "million/uL",
        ("rbc count", "total rbc count", "red blood cells", "erythrocyte count"),
        {"10^6/ul": 1.0, "mill/cmm": 1.0, "million/cmm": 1.0, "x10^12/l": 1.0},
        {"male": (4.5, 5.9), "female": (4.0, 5.2)},
    ),
    TestDef(
        "wbc",
        "White blood cell count",
        CBC,
        "10^3/uL",
        ("wbc count", "tlc", "total leucocyte count", "total leukocyte count", "total wbc count"),
        {"/cmm": 0.001, "cells/ul": 0.001, "/ul": 0.001, "x10^9/l": 1.0, "10^9/l": 1.0},
        {"any": (4.0, 11.0)},
        critical_low=2.0,
        critical_high=30.0,
    ),
    TestDef(
        "platelets",
        "Platelet count",
        CBC,
        "10^3/uL",
        ("platelet count", "plt", "platelet"),
        {"lakh/cmm": 100.0, "lakhs/cmm": 100.0, "/cmm": 0.001, "/ul": 0.001, "x10^9/l": 1.0, "10^9/l": 1.0},
        {"any": (150.0, 450.0)},
        critical_low=50.0,
        critical_high=1000.0,
    ),
    TestDef("mcv", "MCV", CBC, "fL", ("mean corpuscular volume",), ranges={"any": (80.0, 100.0)}),
    TestDef(
        "mch",
        "MCH",
        CBC,
        "pg",
        ("mean corpuscular hemoglobin", "mean corpuscular haemoglobin"),
        ranges={"any": (27.0, 33.0)},
    ),
    TestDef(
        "mchc", "MCHC", CBC, "g/dL", ("mean corpuscular hemoglobin concentration",), {"g/l": 0.1}, {"any": (32.0, 36.0)}
    ),
    TestDef(
        "total_cholesterol",
        "Total cholesterol",
        LIPID,
        "mg/dL",
        ("cholesterol", "serum cholesterol", "cholesterol total", "total cholesterol"),
        {"mmol/l": 38.67},
        {"any": (None, 200.0)},
    ),
    TestDef(
        "ldl",
        "LDL cholesterol",
        LIPID,
        "mg/dL",
        ("ldl cholesterol", "ldl c", "ldl direct", "ldl cholesterol direct"),
        {"mmol/l": 38.67},
        {"any": (None, 100.0)},
    ),
    TestDef(
        "hdl",
        "HDL cholesterol",
        LIPID,
        "mg/dL",
        ("hdl cholesterol", "hdl c", "hdl direct"),
        {"mmol/l": 38.67},
        {"male": (40.0, None), "female": (50.0, None)},
    ),
    TestDef(
        "triglycerides",
        "Triglycerides",
        LIPID,
        "mg/dL",
        ("tg", "triglyceride", "serum triglycerides"),
        {"mmol/l": 88.57},
        {"any": (None, 150.0)},
        critical_high=1000.0,
    ),
    TestDef(
        "creatinine",
        "Creatinine",
        KFT,
        "mg/dL",
        ("serum creatinine", "s creatinine"),
        {"umol/l": 1 / 88.4},
        {"male": (0.7, 1.3), "female": (0.6, 1.1)},
        critical_high=10.0,
    ),
    TestDef("urea", "Urea", KFT, "mg/dL", ("blood urea", "serum urea"), {"mmol/l": 6.006}, {"any": (15.0, 40.0)}),
    TestDef(
        "bun",
        "Blood urea nitrogen",
        KFT,
        "mg/dL",
        ("blood urea nitrogen", "urea nitrogen"),
        {"mmol/l": 2.8},
        {"any": (7.0, 20.0)},
    ),
    TestDef(
        "uric_acid",
        "Uric acid",
        KFT,
        "mg/dL",
        ("serum uric acid",),
        {"umol/l": 1 / 59.48},
        {"male": (3.4, 7.0), "female": (2.4, 6.0)},
    ),
    TestDef(
        "sodium",
        "Sodium",
        KFT,
        "mmol/L",
        ("na", "serum sodium", "na+"),
        {"meq/l": 1.0},
        {"any": (135.0, 145.0)},
        critical_low=120.0,
        critical_high=160.0,
    ),
    TestDef(
        "potassium",
        "Potassium",
        KFT,
        "mmol/L",
        ("k", "serum potassium", "k+"),
        {"meq/l": 1.0},
        {"any": (3.5, 5.1)},
        critical_low=2.5,
        critical_high=6.5,
    ),
    TestDef(
        "chloride", "Chloride", KFT, "mmol/L", ("cl", "serum chloride", "cl-"), {"meq/l": 1.0}, {"any": (98.0, 107.0)}
    ),
    TestDef(
        "bilirubin_total",
        "Bilirubin (total)",
        LFT,
        "mg/dL",
        ("total bilirubin", "bilirubin total", "s bilirubin total"),
        {"umol/l": 1 / 17.1},
        {"any": (0.1, 1.2)},
    ),
    TestDef(
        "bilirubin_direct",
        "Bilirubin (direct)",
        LFT,
        "mg/dL",
        ("direct bilirubin", "bilirubin direct", "conjugated bilirubin"),
        {"umol/l": 1 / 17.1},
        {"any": (0.0, 0.3)},
    ),
    TestDef(
        "alt",
        "ALT (SGPT)",
        LFT,
        "U/L",
        ("sgpt", "alt sgpt", "sgpt alt", "alanine aminotransferase"),
        {"iu/l": 1.0},
        {"any": (7.0, 56.0)},
    ),
    TestDef(
        "ast",
        "AST (SGOT)",
        LFT,
        "U/L",
        ("sgot", "ast sgot", "sgot ast", "aspartate aminotransferase"),
        {"iu/l": 1.0},
        {"any": (8.0, 48.0)},
    ),
    TestDef(
        "alp",
        "Alkaline phosphatase",
        LFT,
        "U/L",
        ("alkaline phosphatase", "alk phos", "sap"),
        {"iu/l": 1.0},
        {"any": (40.0, 129.0)},
    ),
    TestDef("albumin", "Albumin", LFT, "g/dL", ("serum albumin",), {"g/l": 0.1}, {"any": (3.5, 5.0)}),
    TestDef(
        "total_protein",
        "Total protein",
        LFT,
        "g/dL",
        ("serum total protein", "protein total"),
        {"g/l": 0.1},
        {"any": (6.0, 8.3)},
    ),
    TestDef(
        "tsh",
        "TSH",
        THYROID,
        "uIU/mL",
        ("thyroid stimulating hormone", "tsh ultrasensitive", "s tsh"),
        {"miu/l": 1.0, "uiu/ml": 1.0, "mu/l": 1.0},
        {"any": (0.4, 4.0)},
    ),
    TestDef(
        "free_t4", "Free T4", THYROID, "ng/dL", ("ft4", "free thyroxine"), {"pmol/l": 1 / 12.87}, {"any": (0.8, 1.8)}
    ),
    TestDef(
        "t3",
        "Total T3",
        THYROID,
        "ng/dL",
        ("t3 total", "total t3", "triiodothyronine"),
        {"nmol/l": 65.1},
        {"any": (80.0, 200.0)},
    ),
    TestDef(
        "t4",
        "Total T4",
        THYROID,
        "ug/dL",
        ("t4 total", "total t4", "thyroxine"),
        {"nmol/l": 1 / 12.87},
        {"any": (5.0, 12.0)},
    ),
    TestDef(
        "hba1c",
        "HbA1c",
        DIABETES,
        "%",
        ("glycated hemoglobin", "glycosylated hemoglobin", "a1c", "hb a1c"),
        ranges={"any": (4.0, 5.6)},
    ),
    TestDef(
        "glucose_fasting",
        "Fasting glucose",
        DIABETES,
        "mg/dL",
        ("fasting blood sugar", "fbs", "glucose fasting", "fasting plasma glucose", "blood sugar fasting"),
        {"mmol/l": 18.016},
        {"any": (70.0, 99.0)},
        critical_low=50.0,
        critical_high=400.0,
    ),
)
