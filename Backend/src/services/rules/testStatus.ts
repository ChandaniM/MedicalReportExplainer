import { TEST_STATUS } from '../../constants/index.js';
import type { ReportTest } from '../../types/report.js';
import type { TestStatus } from '../../types/explanation.js';

/** A normal range as numbers; a missing side means "no limit". */
interface NumericRange {
  min?: number;
  max?: number;
  /** True when the max itself is outside the range, as in "< 200". */
  maxExclusive?: boolean;
  /** True when the min itself is outside the range, as in "> 40". */
  minExclusive?: boolean;
}

const NUMBER = String.raw`(-?\d+(?:\.\d+)?)`;
/** Trailing unit text a range may carry, e.g. "12 - 15 g/dL". */
const TRAILING_UNIT = String.raw`\s*[a-zA-Zµ/%^0-9]*\s*`;
const BETWEEN = new RegExp(String.raw`^\s*${NUMBER}\s*(?:-|–|to)\s*${NUMBER}${TRAILING_UNIT}$`, 'i');
const BELOW = new RegExp(String.raw`^\s*(<=|≤|<|less than|up to|upto)\s*${NUMBER}${TRAILING_UNIT}$`, 'i');
const ABOVE = new RegExp(String.raw`^\s*(>=|≥|>|more than|greater than)\s*${NUMBER}${TRAILING_UNIT}$`, 'i');
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;
const THOUSANDS_SEPARATOR = /,/g;

const FLAG_TO_STATUS: Record<NonNullable<ReportTest['flag']>, TestStatus> = {
  HIGH: TEST_STATUS.HIGH,
  LOW: TEST_STATUS.LOW,
  ABNORMAL: TEST_STATUS.ABNORMAL,
};

/**
 * Reads a printed value as a number ("1,50,000" -> 150000).
 * @param value - Value as printed
 * @returns The number, or null when the value is not a plain number (e.g. "<0.5", "Negative")
 */
export function parseValue(value: string): number | null {
  const cleaned = value.replace(THOUSANDS_SEPARATOR, '').trim();
  return PLAIN_NUMBER.test(cleaned) ? Number(cleaned) : null;
}

/**
 * Reads a printed normal range: "12 - 15", "4 to 10", "< 200", "up to 40", "> 60".
 * @param range - Range as printed
 * @returns The numeric range, or null when it cannot be read safely
 */
function parseRange(range: string): NumericRange | null {
  const cleaned = range.replace(THOUSANDS_SEPARATOR, '');
  const between = BETWEEN.exec(cleaned);
  if (between) return { min: Number(between[1]), max: Number(between[2]) };
  const below = BELOW.exec(cleaned);
  if (below) return { max: Number(below[2]), maxExclusive: below[1] === '<' };
  const above = ABOVE.exec(cleaned);
  if (above) return { min: Number(above[2]), minExclusive: above[1] === '>' };
  return null;
}

/**
 * Decides whether a test result is normal, high, or low. This is plain code on purpose:
 * severity is never left to AI.
 * Order: a numeric value checked against a readable numeric range; else a text value that
 * matches a text range ("Negative" / "Negative") is normal; else the flag printed on the
 * report (or set by the user); else unknown.
 * @param test - One test result
 * @returns The test status
 */
export function getTestStatus(test: ReportTest): TestStatus {
  const value = parseValue(test.value);
  const range = test.range ? parseRange(test.range) : null;

  if (value !== null && range) {
    const belowMin = range.min !== undefined && (range.minExclusive ? value <= range.min : value < range.min);
    if (belowMin) return TEST_STATUS.LOW;
    const aboveMax = range.max !== undefined && (range.maxExclusive ? value >= range.max : value > range.max);
    if (aboveMax) return TEST_STATUS.HIGH;
    return TEST_STATUS.NORMAL;
  }
  if (test.flag) return FLAG_TO_STATUS[test.flag];
  if (value === null && test.range && test.value.trim().toLowerCase() === test.range.trim().toLowerCase()) {
    return TEST_STATUS.NORMAL;
  }
  return TEST_STATUS.UNKNOWN;
}

/**
 * Tells whether a status needs attention (and so gets reasons, food, and habit tips).
 * @param status - Test status
 * @returns True for high, low, or abnormal
 */
export const needsAttention = (status: TestStatus): boolean =>
  status === TEST_STATUS.HIGH || status === TEST_STATUS.LOW || status === TEST_STATUS.ABNORMAL;
