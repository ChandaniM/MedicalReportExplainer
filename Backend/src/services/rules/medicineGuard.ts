/**
 * No-medicine rule, checked by code on every AI text before the patient sees it.
 *
 * The app never tells anyone which medicine, supplement or remedy to take, how much, or to
 * start, stop, skip or change a medicine they already take. Only their doctor decides that.
 * Blocked:
 * - medicine names (metformin, paracetamol, thyroxine, statins, antibiotics, ...);
 * - doses and how often to take something (500 mg, 60,000 IU, 2 tablets, twice a day after food);
 * - tablets, capsules, syrups, injections, supplements, tonics, herbal or ayurvedic remedies,
 *   unless the sentence only says to ask the doctor about them;
 * - telling the patient to start, stop, skip or change a medicine.
 * Lab values such as "10.1 g/dL" or "68 U/L" are not doses and are allowed.
 */

/** Common medicine names (generic and Indian brand names). Always blocked, even with "ask your doctor". */
const MEDICINE_NAMES = String.raw`(?:paracetamol|acetaminophen|dolo|crocin|calpol|ibuprofen|brufen|combiflam|aspirin|ecosprin|diclofenac|nimesulide|metformin|glycomet|glimepiride|gliclazide|sitagliptin|vildagliptin|teneligliptin|dapagliflozin|empagliflozin|insulin|atorvastatin|rosuvastatin|statins?|amlodipine|telmisartan|losartan|olmesartan|metoprolol|atenolol|ramipril|enalapril|hydrochlorothiazide|furosemide|lasix|torsemide|spironolactone|thyroxine|levothyroxine|thyronorm|eltroxin|carbimazole|methimazole|pantoprazole|omeprazole|rabeprazole|esomeprazole|ranitidine|domperidone|ondansetron|amoxicillin|augmentin|azithromycin|ciprofloxacin|ofloxacin|levofloxacin|doxycycline|cefixime|metronidazole|antibiotics?|prednisolone|dexamethasone|methylprednisolone|steroids?|allopurinol|febuxostat|colchicine|warfarin|clopidogrel|heparin|apixaban|rivaroxaban|ferrous|folic acid|methylcobalamin|cholecalciferol|calcitriol|uprise|shelcal|limcee|becosules|zincovit|multivitamins?|ors sachet)`;

/** Ways to take a medicine. Blocked unless the sentence only defers to the doctor. */
const MEDICINE_FORMS = String.raw`(?:tablets?|tabs?|capsules?|caps?|pills?|syrups?|injections?|injectables?|drips?|ointments?|inhalers?|sachets?|supplements?|supplementation|tonics?|medicines?|medications?|drugs?|dose|doses|dosage)`;

/** Herbal, ayurvedic and home remedies. Always blocked (also in food lists). */
const REMEDY_WORDS = String.raw`(?:ayurvedic|homeopathic|homoeopathic|herbal|unani|kadha|kada|churna|churan|giloy|ashwagandha|triphala|shilajit|wheatgrass|detox|cleanse|home remedy|home remedies|remedy|remedies)`;

/** A dose: a number with a medicine unit that is not a lab unit ("500 mg" yes, "10 mg/dL" no). */
const DOSE = /\b\d+(?:[.,]\d+)*\s*(?:mg|mcg|µg|ug|g|gm|grams?|iu|i\.u\.|units?|ml|tablets?|tabs?|capsules?|caps?|drops?|puffs?|sachets?)\b(?!\s*\/|\s*per\b)/i;

/** How often to take something, next to a medicine word ("twice a day", "after food", "at bedtime"). */
const FREQUENCY = /\b(?:once|twice|thrice|three times|four times|\d+\s*times)\s+(?:a|per|each|every)\s+(?:day|daily|week|weekly)\b|\b(?:after|before|with)\s+(?:food|meals?)\b|\bat bedtime\b|\bon an empty stomach\b|\bdaily dose\b/i;

/** Telling the patient to start, stop, skip or change a medicine. */
const CHANGE_MEDICINE = new RegExp(
  String.raw`\b(?:take|taking|start|starting|stop|stopping|skip|skipping|quit|discontinue|continue|increase|decrease|reduce|double|halve|change|switch|avoid)\s+(?:your\s+|the\s+|any\s+|some\s+|an?\s+|these\s+|this\s+)?(?:\S+\s+){0,2}?${MEDICINE_FORMS}\b`,
  'i',
);

/** The sentence only tells the patient to ask their doctor ("Ask your doctor whether you need iron tablets"). */
const DEFERS_TO_DOCTOR = /\b(?:ask|consult|talk to|speak (?:to|with)|check with|discuss (?:with|it with)|see)\s+(?:your\s+|a\s+)?doctor\b|\byour doctor (?:will|can|may) (?:decide|tell|advise|check|say)\b/i;

/** Plain mentions that explain a result, e.g. "certain medicines", "some drugs". */
const DESCRIPTIVE_MENTION = /\b(?:certain|some|other|many|a few|several|specific)\s+(?:\S+\s+)?(?:medicines?|medications?|drugs?)\b/gi;

const NAME_PATTERN = new RegExp(String.raw`\b${MEDICINE_NAMES}\b`, 'i');
const FORM_PATTERN = new RegExp(String.raw`\b${MEDICINE_FORMS}\b`, 'i');
const REMEDY_PATTERN = new RegExp(String.raw`\b${REMEDY_WORDS}\b`, 'i');

/**
 * Tells whether a sentence recommends, names or doses a medicine, supplement or remedy.
 * @param sentence - One sentence
 * @returns True when the sentence breaks the no-medicine rule
 */
export function isMedicineAdvice(sentence: string): boolean {
  const text = sentence.trim();
  if (NAME_PATTERN.test(text) || REMEDY_PATTERN.test(text)) return true;
  if (DOSE.test(text)) return true;
  if (FREQUENCY.test(text) && FORM_PATTERN.test(text)) return true;
  if (DEFERS_TO_DOCTOR.test(text)) return false;
  if (CHANGE_MEDICINE.test(text)) return true;
  // "Certain medicines can raise ALT" explains a result; it is not advice.
  const withoutMentions = text.replace(DESCRIPTIVE_MENTION, '');
  // Any other medicine word ("Iron tablets can help") is advice unless it is a question for the doctor.
  return FORM_PATTERN.test(withoutMentions) && !text.endsWith('?');
}

