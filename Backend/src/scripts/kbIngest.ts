/**
 * Fills the knowledge library: reads the collected pages in knowledge/medlineplus/, splits them
 * into passages, embeds them (EMBEDDING_PROVIDER: the free local Ollama model by default), and
 * stores them in Qdrant. Pages that did not change and were embedded by the same model are
 * skipped, unless --refresh is given.
 *
 * Usage (from Backend/), after `npm run kb:init` and `npm run kb:collect`:
 *   npm run kb:ingest                 # new and changed pages only
 *   npm run kb:ingest -- --refresh    # re-embed everything
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { EmbeddingQuotaError } from '../services/gemini/embeddingClient.js';
import { currentEmbeddingModel } from '../services/rag/embeddings.js';
import { ingestDocument } from '../services/rag/ingestDocument.js';
import { createKnowledgeClient, ensureKnowledgeCollection } from '../services/rag/knowledgeStore.js';
import type { LabTestDocument } from '../services/rag/medlineplusParser.js';

const KNOWLEDGE_DIR = path.join('knowledge', 'medlineplus');
const MANIFEST_FILE = 'manifest.json';
/** Pause between pages when using the Gemini API, to stay inside its rate limit (Ollama needs none). */
const GEMINI_DELAY_BETWEEN_PAGES_MS = 700;

/**
 * Waits a number of milliseconds.
 * @param ms - How long to wait
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Embeds and stores every new or changed page.
 * @returns Nothing; sets a failing exit code when the library cannot be reached or a page fails
 */
async function main(): Promise<void> {
  const refresh = process.argv.includes('--refresh');
  const model = currentEmbeddingModel();
  const delayMs = model.startsWith('gemini/') ? GEMINI_DELAY_BETWEEN_PAGES_MS : 0;
  console.log(`Embedding with ${model}`);
  const client = createKnowledgeClient();
  await ensureKnowledgeCollection(client);

  const files = (await readdir(KNOWLEDGE_DIR)).filter((file) => file.endsWith('.json') && file !== MANIFEST_FILE).sort();
  if (files.length === 0) throw new Error(`No pages in ${KNOWLEDGE_DIR}/. Run npm run kb:collect first.`);

  let storedPages = 0;
  let unchanged = 0;
  let passages = 0;
  const failed: string[] = [];

  for (const [index, file] of files.entries()) {
    const doc = JSON.parse(await readFile(path.join(KNOWLEDGE_DIR, file), 'utf8')) as LabTestDocument;
    try {
      const outcome = await ingestDocument(client, doc, { refresh });
      if (outcome.result === 'unchanged') {
        unchanged += 1;
        continue;
      }
      storedPages += 1;
      passages += outcome.passages;
      console.log(`[${index + 1}/${files.length}] ${doc.title}: ${outcome.passages} passages`);
      if (delayMs) await sleep(delayMs);
    } catch (err) {
      if (err instanceof EmbeddingQuotaError) {
        console.log(`\nStopped at page ${index + 1}/${files.length}: Gemini's daily embedding limit is used up.`);
        console.log(`Stored this run: ${storedPages} pages (${passages} passages). Run npm run kb:ingest again after the limit resets;`);
        console.log('pages already stored are skipped, so it continues where it stopped.');
        console.log(`Gemini says: ${err.message.split('\n')[0]}`);
        process.exitCode = 1;
        return;
      }
      failed.push(doc.testId);
      console.error(`[${index + 1}/${files.length}] FAILED ${doc.testId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`Done: ${storedPages} pages stored (${passages} passages), ${unchanged} unchanged, ${failed.length} failed.`);
  if (failed.length > 0) {
    console.log(`Run again to retry the failed pages: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(`Ingest failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
