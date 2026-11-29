/**
 * Knowledge ingest worker: pulls "new page" messages from the SQS queue (sent by S3 when the
 * kb-refresh Lambda saves a MedlinePlus page), reads the page from S3, and embeds and stores it.
 * It only makes outgoing requests; nothing on the internet calls the backend.
 *
 * A message is deleted only after its page is stored (or when it is not a page message). A
 * failed message comes back after the queue's visibility timeout and moves to the
 * failed-message queue after a few tries.
 */
import type { IngestResult } from './ingestDocument.js';
import type { LabTestDocument } from './medlineplusParser.js';

/** Wait after a failure before asking the queue again (Ollama or Qdrant may be starting). */
export const RETRY_AFTER_FAILURE_MS = 30_000;

/** One message from the queue. */
export interface QueueMessage {
  receiptHandle: string;
  body: string;
}

/** Everything the worker uses, passed in so it can be tested without AWS, Ollama or Qdrant. */
export interface IngestWorkerDeps {
  /** Long-polls the queue; returns the next message(s), or none. */
  receive: (signal: AbortSignal) => Promise<QueueMessage[]>;
  /** Deletes a handled message from the queue. */
  remove: (receiptHandle: string) => Promise<void>;
  /** Reads a saved page from S3. */
  readPage: (bucket: string, key: string) => Promise<unknown>;
  /** Makes sure the Qdrant collection exists (called once before the first page). */
  prepare: () => Promise<void>;
  /** Embeds and stores one page. */
  ingest: (doc: LabTestDocument) => Promise<IngestResult>;
  log: (entry: Record<string, unknown>) => void;
  wait: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Only pages from this bucket and folder are accepted. */
  bucket: string;
  prefix: string;
}

/** The parts of an S3 event record the worker reads. */
interface S3EventRecord {
  eventName?: string;
  s3?: { bucket?: { name?: string }; object?: { key?: string } };
}

/** What happened to one message. */
export type MessageOutcome = 'ingested' | 'ignored' | 'failed';

/**
 * Decodes an S3 event key (URL-encoded, with "+" for spaces).
 * @param key - Key as written in the event
 * @returns The real object key
 */
export function decodeS3Key(key: string): string {
  return decodeURIComponent(key.replace(/\+/g, ' '));
}

/**
 * Checks that what S3 returned is a cleaned lab-test page for the expected test.
 * @param value - Parsed JSON from the file
 * @param expectedTestId - Test id taken from the file name
 * @returns The page
 * @throws {Error} When it is not a page or the test id does not match the file name
 */
export function toLabTestDocument(value: unknown, expectedTestId: string): LabTestDocument {
  const doc = value as Partial<LabTestDocument> | null;
  if (!doc || typeof doc.testId !== 'string' || typeof doc.title !== 'string' || !Array.isArray(doc.sections)) {
    throw new Error('file is not a lab-test page');
  }
  if (doc.testId !== expectedTestId) throw new Error(`file name says ${expectedTestId} but the page says ${doc.testId}`);
  return doc as LabTestDocument;
}

/**
 * Handles one queue message: ingests every page it names, then deletes it.
 * Messages that are not page events (S3's setup test, other buckets or folders, bad JSON) are deleted and ignored.
 * @param message - The queue message
 * @param deps - Worker helpers
 * @returns What happened; on "failed" the message is left in the queue to be tried again
 */
export async function handleMessage(message: QueueMessage, deps: IngestWorkerDeps): Promise<MessageOutcome> {
  let records: S3EventRecord[];
  try {
    const body = JSON.parse(message.body) as { Event?: string; Records?: S3EventRecord[] };
    if (body.Event === 's3:TestEvent' || !Array.isArray(body.Records)) {
      await deps.remove(message.receiptHandle);
      return 'ignored';
    }
    records = body.Records;
  } catch {
    deps.log({ level: 'warn', message: 'Knowledge queue: message is not JSON; deleted' });
    await deps.remove(message.receiptHandle);
    return 'ignored';
  }

  let ingested = 0;
  try {
    for (const record of records) {
      const bucket = record.s3?.bucket?.name;
      const key = record.s3?.object?.key ? decodeS3Key(record.s3.object.key) : undefined;
      const isPage = record.eventName?.startsWith('ObjectCreated') && bucket === deps.bucket && key?.startsWith(deps.prefix) && key.endsWith('.json');
      if (!isPage || !bucket || !key) {
        deps.log({ level: 'warn', message: 'Knowledge queue: not a page from the knowledge folder; skipped', bucket, key });
        continue;
      }
      const testId = key.slice(deps.prefix.length, -'.json'.length);
      const doc = toLabTestDocument(await deps.readPage(bucket, key), testId);
      const outcome = await deps.ingest(doc);
      ingested += 1;
      deps.log({ level: 'info', message: outcome.result === 'stored' ? 'Knowledge page stored' : 'Knowledge page unchanged', testId, passages: outcome.passages });
    }
  } catch (err) {
    deps.log({ level: 'error', message: 'Knowledge page failed; will be tried again', reason: err instanceof Error ? err.message : String(err) });
    return 'failed';
  }

  await deps.remove(message.receiptHandle);
  return ingested > 0 ? 'ingested' : 'ignored';
}

/**
 * Runs the worker until the signal is aborted: asks the queue for messages and handles them one by one.
 * After a failure it waits RETRY_AFTER_FAILURE_MS before asking again.
 * @param deps - Worker helpers
 * @param signal - Abort to stop (on server shutdown)
 * @returns When stopped
 */
export async function runIngestWorker(deps: IngestWorkerDeps, signal: AbortSignal): Promise<void> {
  let prepared = false;
  deps.log({ level: 'info', message: 'Knowledge ingest worker started', bucket: deps.bucket, prefix: deps.prefix });

  while (!signal.aborted) {
    let failed = false;
    try {
      if (!prepared) {
        await deps.prepare();
        prepared = true;
      }
      const messages = await deps.receive(signal);
      for (const message of messages) {
        if (signal.aborted) break;
        if ((await handleMessage(message, deps)) === 'failed') failed = true;
      }
    } catch (err) {
      if (signal.aborted) break;
      failed = true;
      deps.log({ level: 'error', message: 'Knowledge ingest worker error; retrying', reason: err instanceof Error ? err.message : String(err) });
    }
    if (failed && !signal.aborted) await deps.wait(RETRY_AFTER_FAILURE_MS, signal);
  }

  deps.log({ level: 'info', message: 'Knowledge ingest worker stopped' });
}
