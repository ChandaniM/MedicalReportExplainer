/**
 * Searches the knowledge library from the command line, to check what RAG would retrieve.
 * Usage (from Backend/): npm run kb:search -- "low hemoglobin"   [--limit 5]
 */
import { createKnowledgeClient } from '../services/rag/knowledgeStore.js';
import { findPassages } from '../services/rag/retrieval.service.js';

const DEFAULT_LIMIT = 5;
const PREVIEW_CHARS = 220;

/**
 * Runs one search and prints the passages found.
 * @returns Nothing; sets a failing exit code on error
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const limitAt = args.indexOf('--limit');
  const limit = limitAt >= 0 ? Number(args[limitAt + 1]) || DEFAULT_LIMIT : DEFAULT_LIMIT;
  // Everything except "--limit N" is the question.
  const questionWords = limitAt >= 0 ? [...args.slice(0, limitAt), ...args.slice(limitAt + 2)] : args;
  const question = questionWords.join(' ').trim();
  if (!question) throw new Error('Give a question, e.g. npm run kb:search -- "low hemoglobin"');

  const passages = await findPassages(createKnowledgeClient(), question, { limit });
  console.log(`"${question}" -> ${passages.length} passages\n`);
  for (const [rank, passage] of passages.entries()) {
    console.log(`${rank + 1}. [${passage.score.toFixed(3)}] ${passage.title} > ${passage.section}`);
    console.log(`   ${passage.text.slice(0, PREVIEW_CHARS).replace(/\n/g, ' ')}${passage.text.length > PREVIEW_CHARS ? '…' : ''}`);
    console.log(`   ${passage.url}\n`);
  }
}

main().catch((err: unknown) => {
  console.error(`Search failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
