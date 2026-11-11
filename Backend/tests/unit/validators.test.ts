import { describe, expect, it } from 'vitest';

import { signupBody } from '../../src/validators/auth.validator.js';
import { replaceTestsBody } from '../../src/validators/report.validator.js';

const SIGNUP = { email: 'a@example.com', password: 'longenough', name: 'A', consent: true };

describe('signupBody', () => {
  it('accepts a minimal valid signup', () => {
    expect(signupBody.safeParse(SIGNUP).success).toBe(true);
  });

  it('requires consent to be exactly true', () => {
    expect(signupBody.safeParse({ ...SIGNUP, consent: false }).success).toBe(false);
    expect(signupBody.safeParse({ ...SIGNUP, consent: 'true' }).success).toBe(false);
  });

  it('rejects a future date of birth and a bad sex value', () => {
    expect(signupBody.safeParse({ ...SIGNUP, dateOfBirth: '2999-01-01' }).success).toBe(false);
    expect(signupBody.safeParse({ ...SIGNUP, sex: 'unknown' }).success).toBe(false);
  });
});

describe('replaceTestsBody', () => {
  const id = '6f1c2f0e-8a8b-4c39-9a51-2a1b5b8c9d10';

  it('trims fields and defaults unit and range', () => {
    const result = replaceTestsBody.parse({ tests: [{ name: ' Hb ', value: ' 10 ' }] });
    expect(result.tests[0]).toEqual({ name: 'Hb', value: '10', unit: '', referenceRange: '' });
  });

  it('rejects empty values and duplicate ids', () => {
    expect(replaceTestsBody.safeParse({ tests: [{ name: 'Hb', value: '  ' }] }).success).toBe(false);
    const duplicate = { tests: [{ id, name: 'A', value: '1' }, { id, name: 'B', value: '2' }] };
    expect(replaceTestsBody.safeParse(duplicate).success).toBe(false);
  });
});
