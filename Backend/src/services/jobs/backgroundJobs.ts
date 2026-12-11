import { InvocationType, InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { config } from '../../config/index.js';
import type { UploadedReport } from '../../types/report.js';

/** Marks an event as a background job sent by this API to itself (not an HTTP request). */
export const BACKGROUND_JOB_SOURCE = 'medical-report-explainer.background-job';

/** The work that runs after the API has answered. */
export type BackgroundJob =
  | { type: 'extract'; fileKey: string; report: UploadedReport }
  | { type: 'explain'; reportId: string };

/** The event a Lambda receives for a background job. */
export interface BackgroundJobEvent {
  source: typeof BACKGROUND_JOB_SOURCE;
  job: BackgroundJob;
}

let lambdaClient: LambdaClient | undefined;

/**
 * Starts a background job and returns without waiting for it to finish.
 * - "in-process" (local server): runs it in this process.
 * - "lambda": asks AWS to run this same function again asynchronously with the job as its event,
 *   because a Lambda is frozen as soon as it has answered the HTTP request.
 * @param job - The job to run
 * @param runHere - Runs the job in this process (used in "in-process" mode)
 * @throws When AWS refuses the async invocation (only in "lambda" mode)
 */
export async function startBackgroundJob(job: BackgroundJob, runHere: () => Promise<void>): Promise<void> {
  const { mode, functionName } = config.backgroundJobs;
  if (mode !== 'lambda') {
    void runHere();
    return;
  }
  if (!functionName) throw new Error('BACKGROUND_JOBS=lambda needs AWS_LAMBDA_FUNCTION_NAME (set by the Lambda runtime)');
  lambdaClient ??= new LambdaClient({});
  const event: BackgroundJobEvent = { source: BACKGROUND_JOB_SOURCE, job };
  await lambdaClient.send(
    new InvokeCommand({ FunctionName: functionName, InvocationType: InvocationType.Event, Payload: Buffer.from(JSON.stringify(event)) }),
  );
}

/**
 * Tells whether a Lambda event is one of our background jobs.
 * @param event - Any Lambda event
 */
export function isBackgroundJobEvent(event: unknown): event is BackgroundJobEvent {
  return typeof event === 'object' && event !== null && (event as { source?: unknown }).source === BACKGROUND_JOB_SOURCE;
}
