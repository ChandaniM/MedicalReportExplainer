/**
 * Critical ("panic") values: results so far outside the usual range that the patient should
 * contact a doctor the same day. Decided by plain code, never by AI.
 *
 * IMPORTANT: these limits are a DRAFT based on commonly used laboratory critical-value lists.
 * Labs and hospitals use slightly different limits, and children differ from adults. A doctor
 * must review and approve this table before the app is used by real patients.
 *
 * A test is only checked when its name and unit are recognised. Unknown units are skipped
 * rather than guessed.
 */
import type { ReportTest } from '../../types/report.js';
import { parseValue } from './testStatus.js';

/** How to turn a value in a recognised unit into the unit the limits use. */
interface UnitRule {
  /** Matches the printed unit (lower-cased, spaces removed). */
  unit: RegExp;
  /** Multiply the value by this to get the limits' unit. */
  factor: number;
}

/** One critical-value rule. */
interface CriticalRule {
  /** Short id, e.g. "potassium". */
  id: string;
  /** Matches the test name (lower-cased). */
  name: RegExp;
  /** Names that look similar but are a different test (e.g. HbA1c for haemoglobin). */
  notName?: RegExp;
  /** Recognised units. The value is used as printed when the unit is missing and allowMissingUnit is true. */
  units: UnitRule[];
  allowMissingUnit: boolean;
  /** Below this is critical (in the limits' unit). */
  below?: number;
  /** Above this is critical (in the limits' unit). */
  above?: number;
}

/** Cells per microlitre written in thousands: 10^3/µL, x10³/µL, thou/µL, K/µL, 10^9/L. */
const THOUSANDS_PER_UL = /^(?:x?10\^?3|x?10³|thou|k)\/(?:µl|ul|mm3|cumm|cmm)|^x?10\^?9\/l|^x?10⁹\/l/;
/** Cells per microlitre written in full: /cumm, /µL, cells/mm3. */
const CELLS_PER_UL = /^(?:cells)?\/(?:µl|ul|mm3|mm³|cumm|cmm|cu\.?mm)$/;
const LAKH = /lakh/;

/** The draft critical-value table (adults). A doctor must approve it; see the file comment. */
export const CRITICAL_RULES: readonly CriticalRule[] = Object.freeze([
  {
    id: 'potassium',
    name: /^(?:serum\s+|s\.?\s*)?potassium\b|^k\+?(?:\s|$)/,
    notName: /urine/,
    units: [{ unit: /^(?:mmol|meq)\/l$/, factor: 1 }],
    allowMissingUnit: true,
    below: 2.8,
    above: 6.2,
  },
  {
    id: 'sodium',
    name: /^(?:serum\s+|s\.?\s*)?sodium\b|^na\+?(?:\s|$)/,
    notName: /urine/,
    units: [{ unit: /^(?:mmol|meq)\/l$/, factor: 1 }],
    allowMissingUnit: true,
    below: 120,
    above: 160,
  },
  {
    id: 'glucose',
    name: /glucose|blood sugar|\b(?:fbs|rbs|ppbs|fbg|rbg)\b|fasting sugar|random sugar|post ?prandial sugar/,
    notName: /urine|hba1c|glycated|glycosylated/,
    units: [
      { unit: /^mg\/dl$/, factor: 1 },
      { unit: /^mmol\/l$/, factor: 18 },
    ],
    allowMissingUnit: true,
    below: 50,
    above: 400,
  },
  {
    id: 'haemoglobin',
    name: /^(?:haemoglobin|hemoglobin)\b|^h(?:b|gb)\b/,
    notName: /a1c|glycated|glycosylated|electrophoresis|urine/,
    units: [
      { unit: /^g\/dl$|^gm\/dl$|^gm%$|^g%$/, factor: 1 },
      { unit: /^g\/l$/, factor: 0.1 },
    ],
    allowMissingUnit: true,
    below: 7,
    above: 20,
  },
  {
    id: 'platelets',
    name: /platelet|^plt\b/,
    units: [
      { unit: CELLS_PER_UL, factor: 1 },
      { unit: THOUSANDS_PER_UL, factor: 1000 },
      { unit: LAKH, factor: 100_000 },
    ],
    allowMissingUnit: false,
    below: 20_000,
    above: 1_000_000,
  },
  {
    id: 'wbc',
    name: /leu[ck]ocyte|white (?:blood )?cell|\bwbc\b|\btlc\b/,
    notName: /urine|differential|\bdlc\b/,
    units: [
      { unit: CELLS_PER_UL, factor: 1 },
      { unit: THOUSANDS_PER_UL, factor: 1000 },
    ],
    allowMissingUnit: false,
    below: 2_000,
    above: 30_000,
  },
  {
    id: 'calcium',
    name: /^(?:serum\s+|s\.?\s*)?(?:total\s+)?calcium\b/,
    notName: /ioni[sz]ed|urine/,
    units: [
      { unit: /^mg\/dl$/, factor: 1 },
      { unit: /^mmol\/l$/, factor: 4.008 },
    ],
    allowMissingUnit: true,
    below: 6.5,
    above: 13,
  },
  {
    id: 'inr',
    name: /\binr\b|international normali[sz]ed ratio/,
    units: [{ unit: /^(?:ratio|-)?$/, factor: 1 }],
    allowMissingUnit: true,
    above: 5,
  },
]);

/** A critical result found by code. */
export interface CriticalResult {
  /** Which rule matched, e.g. "potassium". */
  rule: string;
  direction: 'low' | 'high';
}

/**
 * Reads the value in the rule's unit, or null when the unit is not recognised.
 * "1.2 lakh" is read as 120000.
 * @param test - The test result
 * @param rule - The matched rule
 * @returns The value in the limits' unit, or null
 */
function valueInRuleUnit(test: ReportTest, rule: CriticalRule): number | null {
  const valueText = test.value.trim();
  const lakhInValue = LAKH.test(valueText.toLowerCase());
  const value = parseValue(lakhInValue ? valueText.replace(/\s*lakhs?/i, '') : valueText);
  if (value === null) return null;
  if (lakhInValue) return rule.units.some((u) => u.unit === LAKH) ? value * 100_000 : null;

  const unit = (test.unit ?? '').toLowerCase().replace(/\s+/g, '');
  if (!unit) return rule.allowMissingUnit ? value : null;
  const known = rule.units.find((u) => u.unit.test(unit));
  return known ? value * known.factor : null;
}

/**
 * Tells whether a result is at a critical (panic) level that needs a doctor the same day.
 * @param test - One test result
 * @returns The critical result, or null when it is not critical or cannot be checked safely
 */
export function getCriticalResult(test: ReportTest): CriticalResult | null {
  const name = test.name.toLowerCase().trim();
  const section = (test.section ?? '').toLowerCase();
  const rule = CRITICAL_RULES.find((r) => r.name.test(name) && !r.notName?.test(name) && !r.notName?.test(section));
  if (!rule) return null;

  const value = valueInRuleUnit(test, rule);
  if (value === null) return null;
  if (rule.below !== undefined && value < rule.below) return { rule: rule.id, direction: 'low' };
  if (rule.above !== undefined && value > rule.above) return { rule: rule.id, direction: 'high' };
  return null;
}
