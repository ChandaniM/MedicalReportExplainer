import { describe, expect, it } from 'vitest';
import { isDiagnosisClaim, removeDiagnosisClaims, removeDiagnosisItems } from '../src/services/rules/diagnosisGuard.js';

describe('no-diagnosis rule', () => {
  it.each([
    // Telling the patient they have a condition
    'You have kidney stones.',
    'You may have diabetes.',
    'You might have a liver infection.',
    'You are anaemic.',
    "You're diabetic.",
    'You are suffering from thyroid disease.',
    'This confirms iron deficiency anaemia.',
    'Your diagnosis is fatty liver.',
    // Telling the patient they do NOT have a condition
    "You don't have kidney stones.",
    'You do not have diabetes.',
    'There is no sign of infection.',
    'There is no evidence of liver disease.',
    'This rules out anaemia.',
    'Diabetes has been ruled out.',
    'You are free from any disease.',
    'You are not diabetic.',
    // Saying all is well
    'Your kidneys are working well.',
    'Your liver is healthy.',
    'You are perfectly healthy.',
    'There is nothing to worry about.',
    'Nothing serious was found.',
    'These results do not require immediate concern.',
    'There is no kidney problem.',
    // Hindi
    'आपको पथरी है।',
    'आपको डायबिटीज नहीं है।',
    'आपको कोई बीमारी नहीं है।',
    'चिंता की कोई बात नहीं है।',
  ])('blocks: %s', (sentence) => {
    expect(isDiagnosisClaim(sentence)).toBe(true);
  });

  it.each([
    'Your hemoglobin is low.',
    'Your result is within the normal range on your report.',
    'Your potassium level is high at 6.9 mmol/L.',
    'Low hemoglobin can happen when the body lacks iron or vitamin B-12.',
    'This test checks how well your kidneys are filtering blood.',
    'Your urine shows no sign of sugar.',
    "You don't have to fast before this test.",
    'If you have any problems, please talk to your doctor.',
    'Ask your doctor whether you have a thyroid problem.',
    'Do I have kidney disease?',
    'Should I get more tests for diabetes?',
    'आपका हीमोग्लोबिन स्तर कम है।',
  ])('allows: %s', (sentence) => {
    expect(isDiagnosisClaim(sentence)).toBe(false);
  });

  it('removes only the claim sentences and keeps the rest', () => {
    const result = removeDiagnosisClaims('Your creatinine is within the normal range. Your kidneys are working well. Ask your doctor if you have questions.');
    expect(result).toEqual({ text: 'Your creatinine is within the normal range. Ask your doctor if you have questions.', removed: 1 });
  });

  it('returns empty text when every sentence is a claim', () => {
    expect(removeDiagnosisClaims("You don't have kidney stones. Nothing to worry about.")).toEqual({ text: '', removed: 2 });
  });

  it('drops claim items from lists, keeps questions for the doctor', () => {
    expect(removeDiagnosisItems(['Kidney disease', 'You have kidney disease', 'Do I have kidney disease?'])).toEqual({
      items: ['Kidney disease', 'Do I have kidney disease?'],
      removed: 1,
    });
  });
});
