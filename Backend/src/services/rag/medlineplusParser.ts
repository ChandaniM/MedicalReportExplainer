import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';

/** MedlinePlus site address. Only pages under LAB_TESTS_PATH are ever read. */
export const MEDLINEPLUS_ORIGIN = 'https://medlineplus.gov';
export const LAB_TESTS_PATH = '/lab-tests/';

/** Required credit for MedlinePlus public-domain content (see medlineplus.gov/about/using/usingcontent). */
export const MEDLINEPLUS_ATTRIBUTION = 'Source: MedlinePlus, National Library of Medicine';

/** A lab-test page slug, e.g. "complete-blood-count-cbc". Anything else is ignored. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Page sections that are links or citations, not explanations; they are skipped. */
const SKIPPED_HEADINGS = /^(references|related health topics|related medical tests)$/i;

// "Other names: Hb, Hgb" or "Other names for a complete blood count: CBC, ..."
const OTHER_NAMES_PREFIX = /^other names(?: for [^:]*)?:\s*/i;
const LAST_UPDATED_PREFIX = /last updated\s+/i;

/** Which sample a test uses, guessed from how the page describes the test. */
export const SAMPLE_TYPES = ['blood', 'urine', 'stool', 'sputum', 'saliva', 'swab', 'spinal-fluid', 'tissue', 'other'] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];

/** Phrases that show a page's test uses a given sample. */
const SAMPLE_HINTS: [Exclude<SampleType, 'other'>, RegExp][] = [
  ['blood', /blood sample|vein in your arm|finger ?(prick|stick)|heel stick|blood test/i],
  ['urine', /urine sample|urine test|urinate|pee/i],
  ['stool', /stool sample|stool test|bowel movement/i],
  ['sputum', /sputum/i],
  // "Sputum is not the same as saliva" must not count as a saliva test.
  ['saliva', /saliva (sample|test)|spit into|collect (your )?saliva/i],
  ['swab', /\bswab/i],
  ['spinal-fluid', /spinal tap|lumbar puncture|cerebrospinal fluid/i],
  ['tissue', /biopsy|tissue sample/i],
];

/** One titled section of a lab-test page, as plain text. */
export interface PageSection {
  heading: string;
  text: string;
}

/** Everything kept from one MedlinePlus lab-test page. */
export interface LabTestDocument {
  /** The page slug, used as the test's id. */
  testId: string;
  title: string;
  url: string;
  /** Other names the test is known by (e.g. "CBC", "full blood count"). */
  otherNames: string[];
  sampleTypes: SampleType[];
  sections: PageSection[];
  /** Date shown on the page, as written there (e.g. "October 15, 2024"), or null. */
  lastUpdated: string | null;
  source: 'medlineplus';
  attribution: string;
  /** When we downloaded it. */
  collectedAt: string;
}

/**
 * Turns runs of spaces and blank lines into single spaces / single newlines.
 * @param text - Raw text
 * @returns Tidy text
 */
const tidy = (text: string) =>
  text
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

/**
 * Finds every lab-test page linked from the MedlinePlus lab-tests index.
 * @param html - HTML of https://medlineplus.gov/lab-tests/
 * @returns Unique page slugs, sorted
 */
export function parseIndex(html: string): string[] {
  const $ = cheerio.load(html);
  const slugs = new Set<string>();
  $('a[href]').each((_, link) => {
    const href = $(link).attr('href') ?? '';
    const path = href.startsWith(MEDLINEPLUS_ORIGIN) ? href.slice(MEDLINEPLUS_ORIGIN.length) : href;
    if (!path.startsWith(LAB_TESTS_PATH)) return;
    const slug = path.slice(LAB_TESTS_PATH.length).replace(/\/$/, '');
    if (SLUG_PATTERN.test(slug)) slugs.add(slug);
  });
  return [...slugs].sort();
}

/**
 * Reads the text of the elements between one h2 and the next, keeping list items on their own lines.
 * @param $ - Loaded page
 * @param heading - The h2 element
 * @returns Plain text of that section
 */
function sectionText($: cheerio.CheerioAPI, heading: Element): string {
  const parts: string[] = [];
  let node = $(heading).next();
  while (node.length && !node.is('h2')) {
    node.find('li').each((_, item) => {
      $(item).prepend('\n- ');
    });
    node.find('p, br, div').each((_, block) => {
      $(block).append('\n');
    });
    parts.push(node.text());
    node = node.next();
  }
  return tidy(parts.join('\n'));
}

/**
 * Guesses which samples a test uses from the page text.
 * @param text - All section text of the page
 * @returns The matching sample types, or ["other"]
 */
export function guessSampleTypes(text: string): SampleType[] {
  const found = SAMPLE_HINTS.filter(([, pattern]) => pattern.test(text)).map(([type]) => type);
  return found.length > 0 ? found : ['other'];
}

/**
 * Reads one MedlinePlus lab-test page into a clean document: title, other names, the
 * explanation sections (references and related links dropped), sample type, and date.
 * Text only: images and A.D.A.M. (copyrighted) content are never on these pages and are not kept.
 * @param html - HTML of the page
 * @param testId - The page slug
 * @returns The document, or null if the page has no title or no sections
 */
export function parseTestPage(html: string, testId: string): LabTestDocument | null {
  const $ = cheerio.load(html);
  $('script, style, noscript, img, svg, figure').remove();

  const title = tidy($('h1').first().text());
  const sections: PageSection[] = [];
  $('h2').each((_, heading) => {
    const name = tidy($(heading).text());
    if (!name || SKIPPED_HEADINGS.test(name)) return;
    const text = sectionText($, heading);
    if (text) sections.push({ heading: name, text });
  });
  if (!title || sections.length === 0) return null;

  const otherNamesLine = $('p, div')
    .filter((_, el) => OTHER_NAMES_PREFIX.test(tidy($(el).text())) && $(el).children('p, div').length === 0)
    .first();
  const otherNames = otherNamesLine.length
    ? tidy(otherNamesLine.text())
        .replace(OTHER_NAMES_PREFIX, '')
        .split(/,|;/)
        .map((name) => name.trim())
        .filter(Boolean)
    : [];

  const updatedText = $('*:contains("Last updated")').last().text();
  const updated = LAST_UPDATED_PREFIX.test(updatedText) ? tidy(updatedText.split(LAST_UPDATED_PREFIX)[1] ?? '').split('\n')[0]! : null;

  return {
    testId,
    title,
    url: `${MEDLINEPLUS_ORIGIN}${LAB_TESTS_PATH}${testId}/`,
    otherNames,
    sampleTypes: guessSampleTypes(sections.map((section) => section.text).join('\n')),
    sections,
    lastUpdated: updated || null,
    source: 'medlineplus',
    attribution: MEDLINEPLUS_ATTRIBUTION,
    collectedAt: new Date().toISOString(),
  };
}
