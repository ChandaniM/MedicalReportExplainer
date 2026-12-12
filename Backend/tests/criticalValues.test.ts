import { describe, expect, it } from 'vitest';
import { getCriticalResult } from '../src/services/rules/criticalValues.js';
import type { ReportTest } from '../src/types/report.js';

/**
 * A test result.
 * @param name - Test name
 * @param value - Value as printed
 * @param unit - Unit as printed
 * @param section - Report section
 */
const t = (name: string, value: string, unit: string | null, section: string | null = null): ReportTest => ({
  section,
  name,
  value,
  unit,
  range: null,
  flag: null,
});

describe('critical values', () => {
  it.each([
    ['Potassium', '6.9', 'mmol/L', 'high'],
    ['S. Potassium', '2.5', 'mEq/L', 'low'],
    ['Sodium', '118', 'mmol/L', 'low'],
    ['Fasting Blood Sugar (FBS)', '38', 'mg/dL', 'low'],
    ['Random Blood Glucose', '450', 'mg/dL', 'high'],
    ['Glucose', '1.9', 'mmol/L', 'low'],
    ['Haemoglobin (Hb)', '6.5', 'g/dL', 'low'],
    ['Hemoglobin', '60', 'g/L', 'low'],
    ['Platelet Count', '15,000', '/cumm', 'low'],
    ['Platelet Count', '15', '10^3/µL', 'low'],
    ['Platelets', '0.15 lakh', null, 'low'],
    ['Total Leucocyte Count (TLC)', '1,500', '/cumm', 'low'],
    ['WBC', '35', 'x10^3/uL', 'high'],
    ['Serum Calcium', '14', 'mg/dL', 'high'],
    ['PT INR', '6.2', null, 'high'],
  ])('%s %s %s is critical %s', (name, value, unit, direction) => {
    expect(getCriticalResult(t(name, value, unit))).toMatchObject({ direction });
  });

  it.each([
    ['Potassium', '5.4', 'mmol/L'],
    ['Haemoglobin (Hb)', '10.1', 'g/dL'],
    ['Platelet Count', '1,20,000', '/cumm'],
    ['HbA1c', '6.1', '%'],
    ['Glycated Haemoglobin', '5.0', '%'],
    ['Urine Sugar', '450', 'mg/dL'],
    ['Glucose', '450', 'mg/dL', 'URINE ROUTINE'],
    ['Ionised Calcium', '1.0', 'mmol/L'],
    ['Total Cholesterol (TC)', '450', 'mg/dL'],
  ])('%s %s %s is not critical', (name, value, unit, section?: string) => {
    expect(getCriticalResult(t(name, value, unit, section ?? null))).toBeNull();
  });

  it('skips a result whose unit it does not recognise, rather than guessing', () => {
    expect(getCriticalResult(t('Platelet Count', '15', null))).toBeNull();
    expect(getCriticalResult(t('Glucose', '30', 'mg%xyz'))).toBeNull();
    expect(getCriticalResult(t('Potassium', 'Haemolysed', 'mmol/L'))).toBeNull();
  });
});
