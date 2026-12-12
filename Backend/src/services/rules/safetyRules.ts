/**
 * Safety rules run by code on every AI text before the patient sees it:
 * - no diagnosis in either direction (diagnosisGuard.ts);
 * - no medicines, doses, supplements or remedies (medicineGuard.ts).
 * Sentences or list items that break a rule are removed. The prompts carry the same rules.
 */
import { SENTENCE_SPLIT } from '../../constants/index.js';
import { isDiagnosisClaim } from './diagnosisGuard.js';
import { isMedicineAdvice } from './medicineGuard.js';

/** How many sentences or items each rule removed. Logged as counts only, never the text. */
export interface SafetyCounts {
  diagnosis: number;
  medicine: number;
}

/**
 * Says which rule (if any) a sentence or item breaks.
 * @param part - One sentence or list item
 * @returns The broken rule, or null
 */
function brokenRule(part: string): keyof SafetyCounts | null {
  if (isDiagnosisClaim(part)) return 'diagnosis';
  if (isMedicineAdvice(part)) return 'medicine';
  return null;
}

/**
 * Removes the parts that break a rule and counts them.
 * @param parts - Sentences or items
 * @returns The kept parts and the counts
 */
function keepSafeParts(parts: string[]): { kept: string[]; counts: SafetyCounts } {
  const counts: SafetyCounts = { diagnosis: 0, medicine: 0 };
  const kept = parts.filter((part) => {
    const rule = brokenRule(part);
    if (rule) counts[rule] += 1;
    return rule === null;
  });
  return { kept, counts };
}

/**
 * Applies the safety rules to a text, sentence by sentence.
 * @param text - AI text shown to the patient
 * @returns The safe text (may be empty) and what was removed
 */
export function cleanText(text: string): { text: string; counts: SafetyCounts } {
  const { kept, counts } = keepSafeParts(text.split(SENTENCE_SPLIT));
  return { text: kept.join(' ').trim(), counts };
}

/**
 * Applies the safety rules to a list (reasons, foods, tips, questions), item by item.
 * @param items - The list
 * @returns The safe items and what was removed
 */
export function cleanItems(items: string[]): { items: string[]; counts: SafetyCounts } {
  const { kept, counts } = keepSafeParts(items);
  return { items: kept, counts };
}

/**
 * Adds counts into a running total.
 * @param total - Running total (changed)
 * @param more - Counts to add
 */
export function addCounts(total: SafetyCounts, ...more: SafetyCounts[]): void {
  for (const counts of more) {
    total.diagnosis += counts.diagnosis;
    total.medicine += counts.medicine;
  }
}
