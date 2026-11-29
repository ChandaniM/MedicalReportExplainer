/**
 * AWS Lambda "kb-refresh": collects the RAG knowledge pages.
 * Fetches MedlinePlus lab-test pages (public domain), cleans them, and saves new or changed ones
 * to S3 as JSON. It embeds nothing and needs no AI key: the backend's ingest worker embeds the
 * saved pages with its own model (local Ollama). See README.md for setup.
 *
 * Test events: {}  |  {"limit": 3}  |  {"refresh": true}
 */
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { S3Client } from '@aws-sdk/client-s3';
import type { Context } from 'aws-lambda';
import { DELAY_BETWEEN_REQUESTS_MS, fetchMedlinePlusPage, sleep } from '../../../Backend/src/services/rag/medlineplusFetcher.js';
import { loadConfig } from './config.js';
import { type RefreshEvent, type RefreshSummary, runRefresh } from './refresh.js';
import { createS3PageStore } from './s3store.js';

/** Created once per Lambda container and reused across runs. */
let lambda: LambdaClient | undefined;
let s3: S3Client | undefined;

/**
 * Lambda entry point.
 * @param event - Optional run options (limit, refresh); cursor/continuation are set by the Lambda itself
 * @param context - Lambda context (time left, own function name)
 * @returns A summary of the run
 * @throws {Error} When settings are missing or the MedlinePlus index cannot be read (the run fails and is logged)
 */
export async function handler(event: RefreshEvent | null, context: Context): Promise<RefreshSummary> {
  const config = loadConfig(process.env);
  lambda ??= new LambdaClient({});
  s3 ??= new S3Client({});

  return runRefresh(event ?? {}, {
    fetchPage: fetchMedlinePlusPage,
    store: createS3PageStore(s3, config.bucket, config.prefix),
    continueRun: async (next) => {
      // Asynchronous call to this same function: it picks up at next.cursor.
      await lambda!.send(new InvokeCommand({ FunctionName: context.functionName, InvocationType: 'Event', Payload: JSON.stringify(next) }));
    },
    remainingMs: () => context.getRemainingTimeInMillis(),
    pause: async () => {
      await sleep(DELAY_BETWEEN_REQUESTS_MS);
    },
    log: (entry) => console.log(JSON.stringify(entry)),
    maxContinuations: config.maxContinuations,
  });
}
