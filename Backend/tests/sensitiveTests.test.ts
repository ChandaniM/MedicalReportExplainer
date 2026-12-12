import { describe, expect, it } from 'vitest';
import { getSensitiveInfo, SENSITIVE_QUESTION_PATTERN } from '../src/services/rules/sensitiveTests.js';
import { getTestStatus } from '../src/services/rules/testStatus.js';
import type { ReportTest } from '../src/types/report.js';

/**
 * A test result, with its code-decided status.
 * @param name - Test name
 * @param value - Value as printed
 * @param range - Range as printed
 * @param flag - Lab flag
 */
const info = (name: string, value: string, range: string | null = null, flag: ReportTest['flag'] = null) => {
  const test: ReportTest = { section: null, name, value, unit: null, range, flag };
  return getSensitiveInfo(test, getTestStatus(test));
};

describe('sensitive results', () => {
  it.each([
    ['HIV 1 & 2 Antibodies', 'Reactive', 'Non Reactive', { category: 'infection', result: 'flagged' }],
    ['HIV 1 & 2 Antibodies', 'Non Reactive', 'Non Reactive', { category: 'infection', result: 'clear' }],
    ['HBsAg (Australia Antigen)', 'Positive', 'Negative', { category: 'infection', result: 'flagged' }],
    ['Anti HCV', 'Negative', 'Negative', { category: 'infection', result: 'clear' }],
    ['VDRL', 'Reactive 1:8', null, { category: 'infection', result: 'flagged' }],
    ['Serum Beta hCG', '1250', '< 5', { category: 'pregnancy', result: 'flagged' }],
    ['Urine Pregnancy Test (UPT)', 'Negative', null, { category: 'pregnancy', result: 'clear' }],
    ['PSA Total', '9.2', '0 - 4', { category: 'cancer-marker', result: 'flagged' }],
    ['CA-125', '18', '0 - 35', { category: 'cancer-marker', result: 'clear' }],
    ['CEA', '3', null, { category: 'cancer-marker', result: 'unclear' }],
    ['BRCA1 Mutation Analysis', 'Pathogenic variant', null, { category: 'genetic', result: 'unclear' }],
  ])('%s = %s is sensitive', (name, value, range, expected) => {
    expect(info(name, value, range)).toEqual(expected);
  });

  it('uses the lab flag when the value is a number without a range', () => {
    expect(info('PSA', '12', null, 'HIGH')).toEqual({ category: 'cancer-marker', result: 'flagged' });
  });

  it.each(['Haemoglobin', 'HbA1c', 'SGPT (ALT)', 'Platelet Count', 'Urine Sugar', 'Creatinine'])('%s is an ordinary test', (name) => {
    expect(info(name, '1')).toBeNull();
  });

  it.each(['What does reactive HIV mean?', 'Am I pregnant?', 'Is my PSA a sign of cancer?', 'Can hepatitis B spread?', 'क्या मुझे कैंसर है?'])(
    'treats "%s" as a sensitive question',
    (question) => {
      expect(SENSITIVE_QUESTION_PATTERN.test(question)).toBe(true);
    },
  );

  it.each(['Is my hemoglobin ok?', 'What foods help my platelets?', 'Why is my SGPT high?'])('does not treat "%s" as sensitive', (question) => {
    expect(SENSITIVE_QUESTION_PATTERN.test(question)).toBe(false);
  });
});
