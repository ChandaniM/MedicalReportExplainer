/**
 * Connects the knowledge ingest worker to AWS (SQS + S3), Qdrant and the embedding model.
 * Uses the AWS default credentials: `aws login` on a developer machine, the server's IAM role when deployed.
 */
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { config } from '../../config/index.js';
import { ingestDocument } from './ingestDocument.js';
import { type IngestWorkerDeps, runIngestWorker } from './ingestWorker.js';
import { createKnowledgeClient, ensureKnowledgeCollection } from './knowledgeStore.js';

/** Long-poll time: an idle worker makes one request about every 20 seconds. */
const WAIT_TIME_SECONDS = 20;
/** One page at a time: embedding a page can take a while on a CPU, and the queue hides a message for only 5 minutes. */
const MAX_MESSAGES = 1;

/**
 * Waits, but returns early when the signal is aborted.
 * @param ms - How long to wait
 * @param signal - Stops the wait
 */
function waitOrAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Builds the worker's real helpers from the config.
 * @param queueUrl - SQS queue URL
 * @returns The helpers
 */
function createWorkerDeps(queueUrl: string): IngestWorkerDeps {
  const { region, bucket, prefix } = config.knowledgeIngest;
  const sqs = new SQSClient({ region });
  const s3 = new S3Client({ region });
  const qdrant = createKnowledgeClient();

  return {
    async receive(signal) {
      const result = await sqs.send(
        new ReceiveMessageCommand({ QueueUrl: queueUrl, MaxNumberOfMessages: MAX_MESSAGES, WaitTimeSeconds: WAIT_TIME_SECONDS }),
        { abortSignal: signal },
      );
      return (result.Messages ?? []).flatMap((message) =>
        message.ReceiptHandle && message.Body ? [{ receiptHandle: message.ReceiptHandle, body: message.Body }] : [],
      );
    },
    async remove(receiptHandle) {
      await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: receiptHandle }));
    },
    async readPage(fromBucket, key) {
      const object = await s3.send(new GetObjectCommand({ Bucket: fromBucket, Key: key }));
      const text = await object.Body?.transformToString('utf8');
      if (!text) throw new Error(`empty file ${key}`);
      return JSON.parse(text) as unknown;
    },
    async prepare() {
      await ensureKnowledgeCollection(qdrant);
    },
    ingest: (doc) => ingestDocument(qdrant, doc),
    log: (entry) => console.log(JSON.stringify(entry)),
    wait: waitOrAbort,
    bucket,
    prefix,
  };
}

/**
 * Starts the worker in the background when KB_INGEST_QUEUE_URL is set.
 * It runs only with EMBEDDING_PROVIDER=ollama, so the library is never filled with the Gemini quota.
 * @returns A function that stops the worker, or null when it was not started
 */
export function startKnowledgeIngestWorker(): (() => Promise<void>) | null {
  const { queueUrl } = config.knowledgeIngest;
  if (!queueUrl) return null;
  if (config.embedding.provider !== 'ollama') {
    console.log(
      JSON.stringify({ level: 'warn', message: 'Knowledge ingest worker not started: it needs EMBEDDING_PROVIDER=ollama', provider: config.embedding.provider }),
    );
    return null;
  }

  const controller = new AbortController();
  const running = runIngestWorker(createWorkerDeps(queueUrl), controller.signal).catch((err: unknown) => {
    console.error(JSON.stringify({ level: 'error', message: 'Knowledge ingest worker crashed', reason: err instanceof Error ? err.message : String(err) }));
  });
  return async () => {
    controller.abort();
    await running;
  };
}
