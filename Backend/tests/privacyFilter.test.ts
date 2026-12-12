import { describe, expect, it } from 'vitest';
import { collectPersonalValues, purifyForAi, scrubText } from '../src/services/rules/privacyFilter.js';
import type { ReportData } from '../src/types/report.js';

const DATA: ReportData = {
  patient: { name: 'Mr. Rahul Sharma', age: '45', sex: 'M', patientId: 'LAB-778812' },
  report: { lab: 'City Lab', reportType: 'CBC', collectedOn: null, reportedOn: '12/11/2026', doctor: 'Dr. Anita Mehta' },
  tests: [{ section: 'Haematology', name: 'Hemoglobin', value: '11.2', unit: 'g/dL', range: '12-15', flag: 'LOW' }],
  notes: [],
};
const PERSONAL = collectPersonalValues(DATA);

describe('privacy filter', () => {
  it('removes the patient name key and value, and keeps only age and sex of the patient', () => {
    const cleaned = purifyForAi({ patient: DATA.patient, tests: DATA.tests }, PERSONAL);
    expect(cleaned.patient).toEqual({ age: '45', sex: 'M' });
    // The test's own "name" key is kept: it is what the AI explains.
    expect(cleaned.tests).toEqual(DATA.tests);
  });

  it('removes personal keys at any depth, whatever their spelling', () => {
    const cleaned = purifyForAi(
      { report: { doctor: 'Dr. Anita Mehta', lab: 'City Lab' }, extra: { phone_number: '9876543210', Email: 'a@b.in', patient_id: 'x', DOB: '1/1/1980', address: 'Pune' } },
      PERSONAL,
    );
    expect(cleaned).toEqual({ report: { lab: 'City Lab' }, extra: {} });
  });

  it('removes a key, or a list item, whose whole value is personal, with no placeholder left', () => {
    const cleaned = purifyForAi({ referral: 'Rahul Sharma', contactLine: '9876543210', notes: ['Rahul Sharma', 'Fasting sample'] }, PERSONAL);
    expect(cleaned).toEqual({ notes: ['Fasting sample'] });
    expect(JSON.stringify(cleaned)).not.toContain('removed');
  });

  it('deletes the patient name, its parts, the patient id and the doctor name inside text, with nothing in their place', () => {
    const text = 'Rahul Sharma asks about LAB-778812. Is Rahul ok? Dr. Anita Mehta referred him; sharma family.';
    expect(scrubText(text, PERSONAL)).toBe('asks about. Is ok? referred him; family.');
    expect(scrubText('WBC (Rahul Sharma, 9876543210)', PERSONAL)).toBe('WBC');
  });

  it('deletes phone numbers, emails and Aadhaar numbers inside text', () => {
    expect(scrubText('Call me on 98765 43210 or +91-9876543210, mail rahul.s@gmail.com, Aadhaar 1234 5678 9012.')).toBe(
      'Call me on or, mail, Aadhaar.',
    );
    expect(scrubText('My number is 9876543210.')).toBe('My number is.');
  });

  it('never changes a result, even when it equals a short patient id (T-020)', () => {
    const data: ReportData = { ...DATA, patient: { ...DATA.patient, patientId: '250', age: '45' } };
    const tests = [{ section: null, name: 'Total Cholesterol', value: '250', unit: 'mg/dL', range: '< 250', flag: null }];
    const cleaned = purifyForAi({ patient: data.patient, tests }, collectPersonalValues(data));
    expect(cleaned.tests).toEqual(tests);
    // Even a long id never changes a result field.
    const longId = collectPersonalValues({ ...DATA, patient: { ...DATA.patient, patientId: '11.2' } });
    expect(purifyForAi({ tests: DATA.tests }, longId).tests).toEqual(DATA.tests);
  });

  it('never changes age and sex, even when the patient id is the same text', () => {
    const data: ReportData = { ...DATA, patient: { ...DATA.patient, patientId: 'M450', age: 'M450' } };
    expect(purifyForAi({ patient: data.patient }, collectPersonalValues(data)).patient).toEqual({ age: 'M450', sex: 'M' });
  });

  it('only removes a patient id from free text when it has 4+ characters or a letter', () => {
    expect(collectPersonalValues({ ...DATA, patient: { ...DATA.patient, patientId: '250' } })).not.toContain('250');
    expect(collectPersonalValues({ ...DATA, patient: { ...DATA.patient, patientId: '2501' } })).toContain('2501');
    expect(collectPersonalValues({ ...DATA, patient: { ...DATA.patient, patientId: 'P7' } })).toContain('P7');
  });

  it.each(['1,50,000', '150000 - 450000', '6.9 mmol/L', '11.2', '4 - 10 thou/uL', '12/11/2026', 'Hemoglobin (Hb)'])(
    'never changes a text with nothing personal in it: %s',
    (value) => {
      expect(scrubText(value, PERSONAL)).toBe(value);
    },
  );

  it('does not remove a short name part or a name inside another word', () => {
    const values = collectPersonalValues({ ...DATA, patient: { ...DATA.patient, name: 'Ram Li' } });
    expect(values).not.toContain('Li');
    expect(scrubText('Ramp up walking. Ram should rest.', values)).toBe('Ramp up walking. should rest.');
  });

  it('does not change the original object', () => {
    const input = { patient: { ...DATA.patient } };
    purifyForAi(input, PERSONAL);
    expect(input.patient.name).toBe('Mr. Rahul Sharma');
  });
});
