/**
 * Privacy filter: cleans every piece of data before it is sent to Gemini (or to the embedding API).
 *
 * - Personal keys are removed with their values: patient name, patient id, phone, email, address,
 *   date of birth, UHID/MRN, Aadhaar/ABHA, doctor ("name": "Rahul" inside `patient` is removed).
 * - From the patient object only age and sex are kept; they are needed to read the results.
 * - The patient's name and id and the doctor's name are also removed wherever they appear inside
 *   text (a test name, a note, a chat question), and so are phone numbers, emails and Aadhaar numbers.
 *
 * Test names, values, units and ranges are kept: they are what the AI explains.
 */
import type { ReportData } from '../../types/report.js';

/** What replaces a removed personal detail inside text. */
export const REMOVED_MARK = '[removed]';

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
  for (const value of [data.patient.name, data.patient.patientId, data.report.doctor]) {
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
 * Removes personal details from one text: the given personal values, phone numbers, emails and
 * Aadhaar numbers are replaced with REMOVED_MARK.
 * @param text - Any text that will be sent to the AI
 * @param personalValues - From collectPersonalValues (may be empty)
 * @returns The cleaned text
 */
export function scrubText(text: string, personalValues: readonly string[] = []): string {
  let cleaned = text;
  for (const value of personalValues) {
    // Whole words only, so "Ram" never changes "Ramp" (letters and digits in any language count as word characters).
    cleaned = cleaned.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu'), REMOVED_MARK);
  }
  return cleaned.replace(EMAIL_PATTERN, REMOVED_MARK).replace(AADHAAR_PATTERN, REMOVED_MARK).replace(PHONE_PATTERN, REMOVED_MARK);
}

/**
 * Cleans any value before it is sent to the AI: removes personal keys (and their values) at any
 * depth, keeps only age and sex of the patient, and scrubs every text with scrubText.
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
  if (Array.isArray(value)) return value.map((item) => purify(item, personalValues));
  if (value === null || typeof value !== 'object') return value;

  const cleaned: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizeKey(key);
    if (PERSONAL_KEYS.has(normalized)) continue;
    if (onlyKeys && !onlyKeys.has(normalized)) continue;
    cleaned[key] = purify(child, personalValues, normalized === PATIENT_KEY ? PATIENT_KEYS_ALLOWED : undefined);
  }
  return cleaned;
}
