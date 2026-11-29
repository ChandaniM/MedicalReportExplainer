/**
 * Downloads every MedlinePlus lab-test page (public domain "medical test information") and saves
 * each one as clean JSON in knowledge/medlineplus/<testId>.json, plus a manifest.json summary.
 * Polite: one request per second, a plain User-Agent, only pages under /lab-tests/ (allowed by
 * robots.txt). Pages already saved are skipped unless --refresh is given.
 *
 * Usage (from Backend/):
 *   npm run kb:collect                 # all pages, skipping ones already saved
 *   npm run kb:collect -- --limit 5    # only the first 5 (for a quick try)
 *   npm run kb:collect -- --refresh    # download everything again
 */
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DELAY_BETWEEN_REQUESTS_MS, fetchMedlinePlusPage as fetchPage, sleep } from '../services/rag/medlineplusFetcher.js';
import { LAB_TESTS_PATH, MEDLINEPLUS_ORIGIN, parseIndex, parseTestPage } from '../services/rag/medlineplusParser.js';

/** Where the collected pages are saved (relative to Backend/). */
export const KNOWLEDGE_DIR = path.join('knowledge', 'medlineplus');
const MANIFEST_FILE = 'manifest.json';

const JSON_INDENT = 2;

/**
 * Reads the command-line options.
 * @param args - process.argv without node and the script
 * @returns Whether to re-download saved pages, and an optional page limit
 */
function readOptions(args: string[]): { refresh: boolean; limit: number | null } {
  const limitAt = args.indexOf('--limit');
  const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : null;
  return { refresh: args.includes('--refresh'), limit: limit && limit > 0 ? limit : null };
}

/**
 * Collects the pages and writes the manifest.
 * @returns Nothing; sets a failing exit code when the index cannot be read
 */
async function main(): Promise<void> {
  const { refresh, limit } = readOptions(process.argv.slice(2));
  await mkdir(KNOWLEDGE_DIR, { recursive: true });

  const allSlugs = parseIndex(await fetchPage(LAB_TESTS_PATH));
  const slugs = limit ? allSlugs.slice(0, limit) : allSlugs;
  console.log(`Found ${allSlugs.length} lab-test pages; collecting ${slugs.length}${refresh ? ' (refresh)' : ''}`);

  let saved = 0;
  let skipped = 0;
  const failed: { testId: string; reason: string }[] = [];

  for (const [index, slug] of slugs.entries()) {
    const file = path.join(KNOWLEDGE_DIR, `${slug}.json`);
    if (!refresh && existsSync(file)) {
      skipped += 1;
      continue;
    }
    try {
      const doc = parseTestPage(await fetchPage(`${LAB_TESTS_PATH}${slug}/`), slug);
      if (!doc) throw new Error('page has no title or sections');
      await writeFile(file, JSON.stringify(doc, null, JSON_INDENT));
      saved += 1;
      console.log(`[${index + 1}/${slugs.length}] ${doc.title} (${doc.sections.length} sections, ${doc.sampleTypes.join('/')})`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      failed.push({ testId: slug, reason });
      console.error(`[${index + 1}/${slugs.length}] FAILED ${slug}: ${reason}`);
    }
    await sleep(DELAY_BETWEEN_REQUESTS_MS);
  }

  const manifest = {
    source: 'medlineplus',
    attribution: 'Source: MedlinePlus, National Library of Medicine',
    license: 'Public domain (U.S. government medical test information)',
    indexUrl: `${MEDLINEPLUS_ORIGIN}${LAB_TESTS_PATH}`,
    collectedAt: new Date().toISOString(),
    pagesFound: allSlugs.length,
    saved,
    skipped,
    failed,
  };
  await writeFile(path.join(KNOWLEDGE_DIR, MANIFEST_FILE), JSON.stringify(manifest, null, JSON_INDENT));
  console.log(`Done: ${saved} saved, ${skipped} already there, ${failed.length} failed. Files in ${KNOWLEDGE_DIR}/`);
}

main().catch((err: unknown) => {
  console.error(`Collecting failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
