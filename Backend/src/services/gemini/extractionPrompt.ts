/**
 * Prompt and response schema for extracting lab report data with Gemini.
 * Kept short on purpose: every word here is sent (and billed) with each request.
 */

/** Instructions sent with every report file. */
export const EXTRACTION_PROMPT = `Extract the data from this medical lab report. Return only what is printed in the file.
- Include every test result, in report order. section = the heading it is listed under, else null.
- Copy value, unit and range exactly as printed (keep symbols such as <, >, -).
- flag: HIGH, LOW or ABNORMAL only when the report itself marks the result (e.g. H, L, *, "High"); otherwise null. Never decide it yourself.
- Use null for anything not printed. Do not guess, calculate, interpret or diagnose.
- notes: any comments or interpretation text printed on the report, verbatim.
- Skip logos, addresses, page numbers and signatures.`;

const nullableString = { type: 'STRING', nullable: true } as const;

/**
 * Shape Gemini must return (OpenAPI subset used by the Gemini API).
 * A fixed schema means no extra prose in the answer, which keeps output tokens low.
 */
export const EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    patient: {
      type: 'OBJECT',
      properties: { name: nullableString, age: nullableString, sex: nullableString, patientId: nullableString },
      required: ['name', 'age', 'sex', 'patientId'],
    },
    report: {
      type: 'OBJECT',
      properties: {
        lab: nullableString,
        reportType: nullableString,
        collectedOn: nullableString,
        reportedOn: nullableString,
        doctor: nullableString,
      },
      required: ['lab', 'reportType', 'collectedOn', 'reportedOn', 'doctor'],
    },
    tests: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          section: nullableString,
          name: { type: 'STRING' },
          value: { type: 'STRING' },
          unit: nullableString,
          range: nullableString,
          flag: { type: 'STRING', format: 'enum', enum: ['HIGH', 'LOW', 'ABNORMAL'], nullable: true },
        },
        required: ['section', 'name', 'value', 'unit', 'range', 'flag'],
      },
    },
    notes: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['patient', 'report', 'tests', 'notes'],
} as const;
