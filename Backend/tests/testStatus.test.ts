import { describe, expect, it } from 'vitest';
import { getTestStatus } from '../src/services/rules/testStatus.js';
import type { ReportTest } from '../src/types/report.js';

/** Builds a test result with only the fields that matter here. */
const test = (value: string, range: string | null, flag: ReportTest['flag'] = null): ReportTest => ({
  section: null,
  name: 'X',
  value,
  unit: null,
  range,
  flag,
});

describe('getTestStatus', () => {
  it.each([
    ['11.9', '12.0 - 15.0', 'low'],
    ['16', '12.0 - 15.0', 'high'],
    ['12.0', '12.0 - 15.0', 'normal'],
    ['15', '12 to 15', 'normal'],
    ['7.62', '4 - 10 thou/uL', 'normal'],
    ['1,50,000', '1,50,000 - 4,10,000', 'normal'],
    ['210', '< 200', 'high'],
    ['200', '< 200', 'high'],
    ['200', '<= 200', 'normal'],
    ['45', 'up to 40', 'high'],
    ['55', '> 60', 'low'],
  ])('value %s with range %s is %s', (value, range, expected) => {
    expect(getTestStatus(test(value, range))).toBe(expected);
  });

  it('uses the range over a stale flag when both can be read', () => {
    expect(getTestStatus(test('13', '12 - 15', 'LOW'))).toBe('normal');
  });

  it('falls back to the printed flag when the range cannot be read', () => {
    expect(getTestStatus(test('<0.5', '0.2 - 1.0', 'LOW'))).toBe('low');
    expect(getTestStatus(test('Positive', 'Negative', 'ABNORMAL'))).toBe('abnormal');
  });

  it('treats a text value equal to its text range as normal', () => {
    expect(getTestStatus(test('Negative', 'negative'))).toBe('normal');
  });

  it('returns unknown when nothing can be read', () => {
    expect(getTestStatus(test('12', null))).toBe('unknown');
    expect(getTestStatus(test('Positive', 'Negative'))).toBe('unknown');
  });
});
