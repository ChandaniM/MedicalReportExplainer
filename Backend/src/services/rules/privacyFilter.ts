/**
 * Privacy filter: cleans every piece of data before it is sent to Gemini (or to the embedding API).
 *
 * - Personal keys are removed with their values: patient name, patient id, phone, email, address,
 *   date of birth, UHID/MRN, Aadhaar/ABHA, doctor ("name": "Rahul" inside `patient` is removed).
 * - From the patient object only age and sex are kept; they are needed to read the results.
 * - The patient's name and id and the doctor's name are also deleted wherever they appear inside
 *   text (a test name, a note, a chat question), and so are phone numbers, emails and Aadhaar numbers.
 *   Nothing is left in their place. A key whose whole value was personal is removed with its value.
 *
 * Results (value, unit, range, flag, status) and age and sex are never changed: they are what the
 * AI explains. The stored report keeps every detail, so the app still shows them to the patient.
 */
import type { ReportData } from '../../types/report.js';

/** Keys that are always removed, written lower-case with letters only ("patient_id" -> "patientid"). */
const PERSONAL_KEYS: ReadonlySet<string> = new Set([
  'patientname',
  'patientid',
  'phone',
  'phonenumber',
  'mobile',
  'mobilenumber',
  'contact',
  'contactnumber',
  'email',
  'address',
  'dob',
  'dateofbirth',
  'uhid',
  'mrn',
  'aadhaar',
  'aadhar',
  'abha',
  'doctor',
  'referredby',
  'refby',
]);

/** The key that holds the patient's details. */
const PATIENT_KEY = 'patient';
/** The only patient details the AI may see. */
const PATIENT_KEYS_ALLOWED: ReadonlySet<string> = new Set(['age', 'sex']);

/** Result and patient fields that are never changed by the text scrub (a patient id "250" must not wipe a value "250"). */
const DATA_KEYS: ReadonlySet<string> = new Set(['value', 'unit', 'range', 'flag', 'status', 'urgent', 'age', 'sex', 'id', 'usedsources']);

/** A patient id is only removed from free text when it is this long or has a letter, so it cannot match a result. */
const MIN_PLAIN_ID_LENGTH = 4;

/** Indian mobile numbers, with or without +91 and spaces or dashes: 98765 43210, +91-9876543210. */
// Not part of a longer number or a decimal ("6.9"), but a full stop after the number is fine.
const PHONE_PATTERN = /(?<!\d)(?<!\d\.)(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}(?!\d)(?!\.\d)/g;
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Aadhaar numbers: 1234 5678 9012. */
const AADHAAR_PATTERN = /(?<!\d)\d{4}[\s-]\d{4}[\s-]\d{4}(?!\d)/g;

/** Name parts this short are not removed on their own (too likely to match ordinary words). */
const MIN_NAME_PART_LENGTH = 3;
/** Titles that are not part of a person's name. */
const TITLES: ReadonlySet<string> = new Set(['mr', 'mrs', 'ms', 'miss', 'master', 'baby', 'dr', 'shri', 'smt', 'kumari']);

/**
 * Normalizes a key for comparison: lower-case letters only.
 * @param key - A JSON key
 * @returns The normalized key
 */
const normalizeKey = (key: string): string => key.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Escapes text for use inside a regular expression.
 * @param text - Any text
 * @returns The escaped text
 */
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Lists the personal values printed on this report (patient name and its parts, patient id,
 * doctor name and its parts), so they can be removed wherever they appear in text.
 * @param data - The extracted report data
 * @returns The values, longest first
 */
export function collectPersonalValues(data: ReportData): string[] {
  const values = new Set<string>();
  const id = data.patient.patientId?.trim();
  if (id && (id.length >= MIN_PLAIN_ID_LENGTH || /\p{L}/u.test(id))) values.add(id);
  for (const value of [data.patient.name, data.report.doctor]) {
    const text = value?.trim();
    if (!text) continue;
    values.add(text);
    for (const part of text.split(/[\s.,]+/)) {
      if (part.length >= MIN_NAME_PART_LENGTH && !TITLES.has(part.toLowerCase())) values.add(part);
    }
  }
  return [...values].sort((a, b) => b.length - a.length);
}

/**
 * Deletes personal details from one text: the given personal values, phone numbers, emails and
 * Aadhaar numbers are taken out, and the spaces and commas left behind are tidied.
 * "WBC (Rahul Sharma, 9876543210)" becomes "WBC". A text with nothing personal is returned unchanged.
 * @param text - Any text that will be sent to the AI
 * @param personalValues - From collectPersonalValues (may be empty)
 * @returns The cleaned text ("" when the whole text was personal)
 */
export function scrubText(text: string, personalValues: readonly string[] = []): string {
  let cleaned = text;
  for (const value of personalValues) {
    // Whole words only, so "Ram" never changes "Ramp" (letters and digits in any language count as word characters).
    cleaned = cleaned.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu'), '');
  }
  cleaned = cleaned.replace(EMAIL_PATTERN, '').replace(AADHAAR_PATTERN, '').replace(PHONE_PATTERN, '');
  return cleaned === text ? text : tidy(cleaned);
}

/**
 * Tidies a text after details were taken out of it: empty brackets, doubled commas, spaces before
 * punctuation, and repeated spaces.
 * @param text - Text with gaps
 * @returns The tidied text
 */
function tidy(text: string): string {
  return text
    .replace(/\(\s*(?:[,;]\s*)*\)/g, '')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/\(\s*,\s*/g, '(')
    .replace(/\s*,\s*\)/g, ')')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:]+|[\s,;:]+$/g, '');
}

/**
 * Cleans any value before it is sent to the AI: removes personal keys (and their values) at any
 * depth, keeps only age and sex of the patient, and scrubs every text with scrubText, except
 * result fields (DATA_KEYS). A text that was only personal is removed with its key, or from its list.
 * @param value - The data to send (objects, arrays, texts, numbers)
 * @param personalValues - From collectPersonalValues
 * @returns A cleaned copy; the original is not changed
 */
export function purifyForAi<T>(value: T, personalValues: readonly string[] = []): T {
  return purify(value, personalValues) as T;
}

/**
 * The recursive part of purifyForAi.
 * @param value - Any value
 * @param personalValues - From collectPersonalValues
 * @param onlyKeys - When set, only these keys of this object are kept
 * @returns The cleaned copy
 */
function purify(value: unknown, personalValues: readonly string[], onlyKeys?: ReadonlySet<string>): unknown {
  if (typeof value === 'string') return scrubText(value, personalValues);
  if (Array.isArray(value)) {
    return value.map((item) => purify(item, personalValues)).filter((item, index) => !isEmptiedText(value[index], item));
  }
  if (value === null || typeof value !== 'object') return value;

  const cleaned: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizeKey(key);
    if (PERSONAL_KEYS.has(normalized)) continue;
    if (onlyKeys && !onlyKeys.has(normalized)) continue;
    if (DATA_KEYS.has(normalized)) {
      cleaned[key] = child;
      continue;
    }
    const next = purify(child, personalValues, normalized === PATIENT_KEY ? PATIENT_KEYS_ALLOWED : undefined);
    // The whole value was personal (e.g. "referral": "Rahul Sharma"): drop the key too.
    if (!isEmptiedText(child, next)) cleaned[key] = next;
  }
  return cleaned;
}

/**
 * Tells whether a non-empty text became empty because all of it was personal.
 * @param before - The original value
 * @param after - The cleaned value
 * @returns True when it should be dropped
 */
function isEmptiedText(before: unknown, after: unknown): boolean {
  return typeof before === 'string' && before.trim() !== '' && after === '';
}
