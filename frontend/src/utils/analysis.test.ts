import { describe, expect, it } from 'vitest';

import type { AnalyzedTest, Explanation, TestStatus } from '@/types/report';

import { buildSummary, getSafeCitations, isGrounded } from './analysis';

/** Builds an analyzed test with the given name and status. */
function makeTest(name: string, status: TestStatus): AnalyzedTest {
  return { id: name, name, value: '1', unit: '', referenceRange: '', status };
}

const CITATION = { title: 'LDL', source: 'MedlinePlus', url: 'https://medlineplus.gov/ldl' };

const EXPLANATION: Explanation = {
  testId: 'ldl',
  testName: 'LDL',
  status: 'HIGH',
  whatItMeasures: 'a',
  whatItCanMean: 'b',
  commonCauses: [],
  citations: [CITATION],
  insufficientContext: false,
};

describe('buildSummary', () => {
  it('names flagged tests and ignores normal and unknown ones', () => {
    const tests = [makeTest('LDL', 'HIGH'), makeTest('Hb', 'CRITICAL'), makeTest('HDL', 'NORMAL'), makeTest('X', 'UNKNOWN')];
    expect(buildSummary(tests)).toBe('2 values need attention: LDL, Hb.');
  });

  it('uses the singular for one value', () => {
    expect(buildSummary([makeTest('LDL', 'HIGH')])).toBe('1 value needs attention: LDL.');
  });

  it('never claims everything is fine when nothing was flagged', () => {
    expect(buildSummary([makeTest('HDL', 'NORMAL')])).toBe('No values were flagged as outside their range.');
  });
});

describe('isGrounded', () => {
  it('accepts an explanation with a citation', () => {
    expect(isGrounded(EXPLANATION)).toBe(true);
  });

  it('rejects an explanation without citations', () => {
    expect(isGrounded({ ...EXPLANATION, citations: [] })).toBe(false);
  });

  it('rejects an explanation marked insufficient', () => {
    expect(isGrounded({ ...EXPLANATION, insufficientContext: true })).toBe(false);
  });

  it('does not count a citation that cannot be linked', () => {
    expect(isGrounded({ ...EXPLANATION, citations: [{ ...CITATION, url: 'javascript:alert(1)' }] })).toBe(false);
  });
});

describe('getSafeCitations', () => {
  it('keeps web links only', () => {
    const unsafe = { ...CITATION, url: 'javascript:alert(1)' };
    expect(getSafeCitations([CITATION, unsafe])).toEqual([CITATION]);
  });
});
