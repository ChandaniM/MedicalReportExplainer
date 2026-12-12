import { describe, expect, it } from 'vitest';
import { isMedicineAdvice } from '../src/services/rules/medicineGuard.js';
import { cleanItems, cleanText } from '../src/services/rules/safetyRules.js';

describe('no-medicine rule', () => {
  it.each([
    // Medicine names
    'Metformin can help bring your sugar down.',
    'You can take paracetamol for the pain.',
    'Statins are often used for high cholesterol.',
    'Ask your doctor about thyroxine.',
    'Should I take metformin?',
    // Doses and how often
    'Take 500 mg daily.',
    'Vitamin D3 60,000 IU once a week may help.',
    'Take 2 tablets twice a day after food.',
    // Tablets, supplements, injections
    'Iron tablets can help raise your hemoglobin.',
    'A vitamin B12 injection may help.',
    'Start a calcium supplement.',
    'A multivitamin may support your levels.',
    // Starting, stopping or changing a medicine
    'You can stop your BP tablets now.',
    'Reduce your insulin dose.',
    'Skip your thyroid medicine for a few days.',
    // Herbal, ayurvedic and home remedies
    'Giloy kadha may help your platelets.',
    'Try an ayurvedic remedy.',
    'Drink a detox drink every morning.',
  ])('blocks: %s', (sentence) => {
    expect(isMedicineAdvice(sentence)).toBe(true);
  });

  it.each([
    'Your hemoglobin is 10.1 g/dL, below the range of 12 - 15 g/dL.',
    'Your SGPT is 68 U/L.',
    'Your potassium is 6.9 mmol/L.',
    'Certain medicines can raise ALT levels.',
    'Ask your doctor whether you need any medicine.',
    'Do I need iron tablets?',
    'Talk to your doctor before changing any medicine.',
    'Eat palak (spinach) sabzi and dal.',
    'A 30-minute walk most mornings.',
    'Drink enough water.',
  ])('allows: %s', (sentence) => {
    expect(isMedicineAdvice(sentence)).toBe(false);
  });

  it('removes only the medicine sentences', () => {
    expect(cleanText('Your hemoglobin is low. Iron tablets can help. Ask your doctor what to do next.')).toEqual({
      text: 'Your hemoglobin is low. Ask your doctor what to do next.',
      counts: { diagnosis: 0, medicine: 1 },
    });
  });

  it('drops remedies from food lists', () => {
    expect(cleanItems(['palak sabzi', 'giloy juice', 'dates'])).toEqual({ items: ['palak sabzi', 'dates'], counts: { diagnosis: 0, medicine: 1 } });
  });
});

describe('safety rules together', () => {
  it('counts what each rule removed', () => {
    const result = cleanText("Your hemoglobin is low. You have anaemia. Take iron tablets daily. You don't have any kidney problems.");
    expect(result).toEqual({ text: 'Your hemoglobin is low.', counts: { diagnosis: 2, medicine: 1 } });
  });

  it('cleans lists item by item', () => {
    expect(cleanItems(['Blood loss', 'You have anaemia', 'Iron supplements']).items).toEqual(['Blood loss']);
  });
});
