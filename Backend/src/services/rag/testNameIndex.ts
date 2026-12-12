import { REPORT_NAME_ALIASES } from './testAliases.js';

/**
 * Matches test names printed on a report to MedlinePlus pages by NAME (title, the page's "other
 * names", and known Indian report names), not by meaning. Meaning search alone confuses
 * look-alike names (hemoglobin vs. haptoglobin), which is not acceptable for medical content.
 */

/** Words that do not change which test is meant ("Serum Creatinine" = "Creatinine Test"). */
const FILLER_WORDS = new Set(['test', 'tests', 'testing', 'blood', 'serum', 'plasma', 'level', 'levels', 'count', 'total', 's', 'the', 'of', 'a', 'an', 'in', 'for', 'your']);

/** What the index needs to know about one library page. */
export interface PageNames {
  testId: string;
  title: string;
  otherNames: string[];
}

/**
 * Normalizes a name into a word-order-free key: lowercase, letters and digits only, filler words
 * removed, words sorted. "Urine Protein" and "Protein in Urine" give the same key.
 * @param name - Any test name
 * @returns The key ("" when nothing meaningful is left)
 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && !FILLER_WORDS.has(word))
    .sort()
    .join(' ');
}

/**
 * Keys for one name, strongest first: the whole name and the name without its brackets are
 * "primary"; what is inside brackets (often an abbreviation, e.g. "(SGPT)") is "secondary".
 * @param name - A title, other name, or report test name
 * @returns Primary and secondary keys (no empty keys)
 */
export function nameKeys(name: string): { primary: string[]; secondary: string[] } {
  const inBrackets = [...name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1]!);
  const unique = (keys: string[]) => [...new Set(keys.filter(Boolean))];
  const primary = unique([nameKey(name), nameKey(name.replace(/\([^)]*\)/g, ' '))]);
  return { primary, secondary: unique(inBrackets.map(nameKey)).filter((key) => !primary.includes(key)) };
}

/** Looks up which library pages a report's test name refers to. */
export class TestNameIndex {
  private readonly primary = new Map<string, Set<string>>();
  private readonly secondary = new Map<string, Set<string>>();

  /**
   * @param pages - Every page in the library
   * @param aliases - Report names -> page id (they count as primary names)
   */
  constructor(pages: PageNames[], aliases: Readonly<Record<string, string>> = REPORT_NAME_ALIASES) {
    const known = new Set(pages.map((page) => page.testId));
    for (const page of pages) {
      for (const name of [page.title, ...page.otherNames]) {
        const keys = nameKeys(name);
        keys.primary.forEach((key) => this.add(this.primary, key, page.testId));
        keys.secondary.forEach((key) => this.add(this.secondary, key, page.testId));
      }
    }
    // Aliases only count when their page is actually in the library.
    for (const [name, testId] of Object.entries(aliases)) {
      if (known.has(testId)) nameKeys(name).primary.forEach((key) => this.add(this.primary, key, testId));
    }
  }

  /**
   * Adds one key -> page entry.
   * @param map - Primary or secondary map
   * @param key - Name key
   * @param testId - Page id
   */
  private add(map: Map<string, Set<string>>, key: string, testId: string): void {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(testId);
  }

  /**
   * Finds the pages a report's test name refers to. Tries the report name's keys strongest first,
   * against page primary names, then against bracket abbreviations. Usually one page; several only
   * when the name is truly shared (the best passage then decides).
   * @param reportName - Test name as printed, e.g. "HEMOGLOBIN (HB)" or "SGPT"
   * @returns Matching page ids, or [] when the name is not known
   */
  match(reportName: string): string[] {
    const keys = nameKeys(reportName);
    const ordered = [...keys.primary, ...keys.secondary];
    for (const map of [this.primary, this.secondary]) {
      for (const key of ordered) {
        const pages = map.get(key);
        if (pages?.size) return [...pages];
      }
    }
    return [];
  }
}
