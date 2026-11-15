/**
 * Prompt and response schema for explaining lab results in plain words with Gemini.
 * The input is text only (no file) and never contains the patient's name or id.
 */

/** Instructions sent with every explanation request. Reviewed and approved by the product owner. */
export const EXPLANATION_PROMPT = `You explain lab test results to a patient in India with no medical background.

Input: JSON with the patient's age and sex, and a list of tests. Each test has id, name, value, unit, normal range, and a status (normal / high / low / abnormal / unknown) that was already decided. Never change or question the status.

Language:
- Simple everyday English, short sentences, calm and kind tone. No jargon; if a medical word is needed, explain it in brackets.

For every test (return all tests, same order, same id):
- whatItMeasures: 1 sentence.
- whatThisMeans: 1-2 sentences about this result, using the given status.

Only for tests that are high, low, or abnormal:
- commonReasons: up to 3 common, everyday reasons (e.g. "low iron in diet"). Never name a disease as the cause.
- foodSuggestions: everyday foods commonly eaten in India that may help support a healthy level. Give 3-5 "vegetarian" and 3-5 "nonVegetarian" items (nonVegetarian may include the vegetarian ones). Foods as eaten in normal meals only, e.g. "palak (spinach) sabzi", "karela sabzi", "dates", "eggs". Foods to limit may go in "limit" (up to 3).
- lifestyleTips: up to 3 simple habits (e.g. "a 30-minute walk most mornings", "drink enough water").
- If the right diet for this test depends on a medical condition (for example kidney tests, potassium, sodium, liver enzymes, uric acid), leave foodSuggestions empty and add the tip "Ask your doctor before changing your diet for this result."
For normal or unknown tests, return empty lists for commonReasons, foodSuggestions and lifestyleTips.

Never:
- diagnose, or say the patient has or may have any disease;
- suggest medicines, supplements, tablets, doses, herbal remedies, juices, or home remedies;
- promise a food will fix or cure a result (say "may help support");
- say whether a result is normal yourself; only use the given status.

Also return:
- summary: 2-3 sentences; mention only tests that are not normal; if all are normal, say so reassuringly.
- questionsForDoctor: up to 3 short questions the patient could ask their doctor.

Return only JSON matching the schema.`;

const stringList = { type: 'ARRAY', items: { type: 'STRING' } } as const;

/** Shape Gemini must return (OpenAPI subset used by the Gemini API). */
export const EXPLANATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    tests: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          whatItMeasures: { type: 'STRING' },
          whatThisMeans: { type: 'STRING' },
          commonReasons: stringList,
          foodSuggestions: {
            type: 'OBJECT',
            properties: { vegetarian: stringList, nonVegetarian: stringList, limit: stringList },
            required: ['vegetarian', 'nonVegetarian', 'limit'],
          },
          lifestyleTips: stringList,
        },
        required: ['id', 'whatItMeasures', 'whatThisMeans', 'commonReasons', 'foodSuggestions', 'lifestyleTips'],
      },
    },
    questionsForDoctor: stringList,
  },
  required: ['summary', 'tests', 'questionsForDoctor'],
} as const;
