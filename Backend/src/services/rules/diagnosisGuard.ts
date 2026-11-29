/**
 * No-diagnosis rule, checked by code on every AI text before the patient sees it.
 *
 * The app explains results; it never tells a patient whether they have a disease or condition,
 * in either direction:
 * - not "you have kidney stones", "you are diabetic", "this confirms anaemia";
 * - not "you don't have kidney stones", "no sign of diabetes", "your liver is healthy",
 *   "this rules out infection", "nothing to worry about".
 * Only a doctor can say that, after looking at the whole person.
 *
 * A sentence that makes such a claim is removed. Questions (ending in "?") are kept, because
 * "Do I have kidney disease?" is a fair question for the patient to ask their doctor.
 * The prompts carry the same rule; this is the safety net when the AI breaks it.
 */

/** Words that name a disease or condition. Used with "you have / you may have / you are". */
const CONDITION_WORDS = String.raw`(?:disease|diseases|disorder|syndrome|infection|infections|cancer|tumou?r|diabetes|diabetic|pre-?diabetes|anaemia|anemia|anaemic|anemic|hepatitis|cirrhosis|fatty liver|stones?|failure|deficiency|leuka?emia|thalassa?emia|hypothyroidism|hyperthyroidism|thyroid problem|gout|jaundice|dengue|malaria|typhoid|tuberculosis|\bTB\b|HIV|AIDS|PCOS|condition|illness|problem|problems)`;

/** Sentences that tell the patient they have (or probably have) a condition. */
const HAS_CONDITION: RegExp[] = [
  // "you have / you may have / you are suffering from ... diabetes" (up to 4 words in between)
  new RegExp(
    String.raw`\byou(?:'ve| have| has| had| might have| may have| could have| probably have| likely have| are likely to have| are suffering from| suffer from| have got| are diagnosed with| have been diagnosed with)\s+(?:\S+\s+){0,4}?${CONDITION_WORDS}`,
    'i',
  ),
  /\byou(?:'re| are)\s+(?:a\s+)?(?:diabetic|pre-?diabetic|anaemic|anemic|hypothyroid|hyperthyroid)\b/i,
  new RegExp(String.raw`\b(?:confirms?|proves?|diagnoses?)\b.*${CONDITION_WORDS}`, 'i'),
  /\byour diagnosis\b/i,
];

/** "If you have diabetes, ..." or "ask whether you have ..." is not a claim. */
const CONDITIONAL_BEFORE_YOU = /\b(?:if|whether|unless|in case|when)\s+(?:\S+\s+){0,2}?you\b/i;

/** Sentences that tell the patient they do NOT have a condition, or that all is well. */
const RULES_OUT_CONDITION: RegExp[] = [
  new RegExp(String.raw`\byou\s+(?:do\s+not|don't|dont|does\s+not|doesn't)\s+have\s+(?:\S+\s+){0,4}?${CONDITION_WORDS}`, 'i'),
  /\byou\s+(?:do\s+not|don't|dont)\s+(?:have|need)\s+to\s+(?:worry|be worried|be concerned)\b/i,
  /\byou(?:'re| are)\s+(?:not|free (?:of|from))\s+(?:a\s+)?(?:\S+\s+){0,2}?(?:diabetic|anaemic|anemic|disease|infection|illness|problems?|conditions?|at risk)\b/i,
  /\bfree\s+(?:of|from)\s+(?:any\s+)?(?:\S+\s+)?(?:disease|diseases|infection|illness|problems?|conditions?)\b/i,
  new RegExp(String.raw`\bno\s+(?:sign|signs|evidence|indication|indications|risk|chance)\s+of\s+(?:any\s+)?(?:\S+\s+){0,2}?${CONDITION_WORDS}`, 'i'),
  /\b(?:rules?|ruled|ruling)\s+out\b/i,
  /\b(?:nothing|no need|no reason)\s+to\s+(?:worry|be worried|be concerned)\b/i,
  /\bnothing\s+(?:serious|wrong|to be concerned about)\b/i,
  /\b(?:do|does|did)\s+not\s+(?:require|need)\s+(?:any\s+)?(?:immediate\s+)?(?:concern|attention|worry|follow-?up)\b/i,
  /\bno\s+(?:immediate\s+)?(?:concern|cause for concern|need for concern)\b/i,
  /\byou(?:'re| are)\s+(?:perfectly\s+|completely\s+|totally\s+)?(?:healthy|fine|disease-free|in good health)\b/i,
  /\byour\s+(?:kidneys?|liver|heart|thyroid|pancreas|lungs?|body|health)\s+(?:is|are)\s+(?:perfectly\s+|completely\s+)?(?:healthy|fine|perfect|good|okay|ok|normal|working (?:well|fine|normally|properly))\b/i,
  new RegExp(String.raw`\bno\s+(?:kidney|liver|heart|thyroid|blood|sugar)\s+${CONDITION_WORDS}`, 'i'),
  /\b(?:is|are)\s+not\s+(?:a\s+)?(?:sign|signs|symptom)\s+of\s+(?:any\s+)?(?:disease|illness|problem|condition)\b/i,
];

/** Hindi words for diseases and conditions (the chat may answer in Hindi). */
const HINDI_CONDITION_WORDS = '(?:बीमारी|रोग|डायबिटीज़?|मधुमेह|शुगर की बीमारी|पथरी|कैंसर|संक्रमण|इन्फेक्शन|एनीमिया|हेपेटाइटिस|पीलिया|थायराइड की बीमारी|समस्या|समस्याएं)';

/** The same rule in Hindi: "you have X" and "you don't have X / no need to worry". */
const HINDI_CLAIMS: RegExp[] = [
  new RegExp(`आप(?:को|में)\\s+(?:\\S+\\s+){0,4}?${HINDI_CONDITION_WORDS}\\s+(?:है|हैं|हो सकती है|हो सकता है|होने की संभावना है)`),
  new RegExp(`आप(?:को|में)\\s+(?:\\S+\\s+){0,4}?${HINDI_CONDITION_WORDS}\\s+नहीं`),
  new RegExp(`कोई\\s+(?:\\S+\\s+)?${HINDI_CONDITION_WORDS}\\s+नहीं`),
  /चिंता\s+(?:की|करने की)\s+(?:कोई\s+)?(?:बात|ज़रूरत|जरूरत)\s+नहीं/,
  /आप\s+(?:पूरी तरह\s+)?(?:स्वस्थ|ठीक)\s+हैं/,
];

/** Every pattern the guard checks. */
export const DIAGNOSIS_PATTERNS: readonly RegExp[] = Object.freeze([...HAS_CONDITION, ...RULES_OUT_CONDITION, ...HINDI_CLAIMS]);

/** Splits text into sentences, keeping each sentence's own punctuation (also the Hindi "।"). */
const SENTENCE_SPLIT = /(?<=[.!?।])\s+/;

/**
 * Tells whether one sentence tells the patient they have, or do not have, a condition.
 * Questions are never claims.
 * @param sentence - One sentence
 * @returns True when the sentence makes a diagnosis claim
 */
export function isDiagnosisClaim(sentence: string): boolean {
  const trimmed = sentence.trim();
  if (trimmed.endsWith('?')) return false;
  const hasClaim = HAS_CONDITION.some((pattern) => {
    const match = pattern.exec(trimmed);
    return match !== null && !CONDITIONAL_BEFORE_YOU.test(trimmed.slice(0, match.index + match[0].length));
  });
  return hasClaim || [...RULES_OUT_CONDITION, ...HINDI_CLAIMS].some((pattern) => pattern.test(trimmed));
}

/** Result of cleaning one text. */
export interface GuardedText {
  text: string;
  /** How many sentences were removed. */
  removed: number;
}

/**
 * Removes every sentence that makes a diagnosis claim, in either direction.
 * @param text - AI text shown to the patient
 * @returns The text without those sentences, and how many were removed
 */
export function removeDiagnosisClaims(text: string): GuardedText {
  const sentences = text.split(SENTENCE_SPLIT);
  const kept = sentences.filter((sentence) => !isDiagnosisClaim(sentence));
  return { text: kept.join(' ').trim(), removed: sentences.length - kept.length };
}

/**
 * Cleans a list of short AI items (reasons, tips): items that make a diagnosis claim are dropped.
 * @param items - The list
 * @returns The kept items, and how many were dropped
 */
export function removeDiagnosisItems(items: string[]): { items: string[]; removed: number } {
  const kept = items.filter((item) => !isDiagnosisClaim(item));
  return { items: kept, removed: items.length - kept.length };
}
