/**
 * Sets up the RAG knowledge library (run once, safe to run again): downloads the embedding model
 * into Ollama (when EMBEDDING_PROVIDER=ollama) and creates the Qdrant collection.
 * Usage (from Backend/): npm run kb:init   -- needs: docker compose up -d qdrant ollama
 */
import { config } from '../config/index.js';
import { ensureOllamaModel } from '../services/ollama/ollamaEmbeddingClient.js';
import { createKnowledgeClient, ensureKnowledgeCollection } from '../services/rag/knowledgeStore.js';

/**
 * Runs the setup and prints the result.
 * @returns Nothing; sets a failing exit code on error
 */
async function main(): Promise<void> {
  try {
    if (config.embedding.provider === 'ollama') {
      console.log(`Making sure Ollama has "${config.embedding.ollamaModel}" (first time downloads ~270 MB)...`);
      await ensureOllamaModel();
      console.log(`Ollama model "${config.embedding.ollamaModel}" is ready`);
    }
    const result = await ensureKnowledgeCollection(createKnowledgeClient());
    const { collection, url, embeddingDimensions } = config.qdrant;
    console.log(
      result === 'created'
        ? `Created knowledge library "${collection}" (${embeddingDimensions}-number embeddings) at ${url}`
        : `Knowledge library "${collection}" already exists at ${url}; nothing to do`,
    );
  } catch (err) {
    console.error(`Knowledge library setup failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

await main();
