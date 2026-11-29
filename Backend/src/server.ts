import { config } from './config/index.js';
import { createApp } from './app.js';
import { startKnowledgeIngestWorker } from './services/rag/ingestQueue.js';

const server = createApp().listen(config.port, () => {
  console.log(JSON.stringify({ level: 'info', message: `API listening on port ${config.port}` }));
});

/** Pulls new knowledge pages from SQS in the background (only when KB_INGEST_QUEUE_URL is set). */
const stopIngestWorker = startKnowledgeIngestWorker();

/**
 * Stops the ingest worker, stops accepting new connections, and exits once in-flight requests finish.
 * @param signal - The OS signal that triggered shutdown
 */
function shutdown(signal: string): void {
  console.log(JSON.stringify({ level: 'info', message: `${signal} received, shutting down` }));
  void (stopIngestWorker?.() ?? Promise.resolve()).finally(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
