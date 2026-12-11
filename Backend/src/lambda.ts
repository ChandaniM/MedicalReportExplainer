/**
 * AWS Lambda entry point. One function serves two kinds of events:
 * - HTTP requests from the Lambda Function URL, handled by the same Express app as the local server;
 * - background jobs (Gemini extraction and explanation) that the API sends to itself as async
 *   invocations, because a Lambda is frozen as soon as it has answered an HTTP request.
 * Local development keeps using `server.ts`.
 */
import serverless from 'serverless-http';
import { createApp } from './app.js';
import { type BackgroundJob, isBackgroundJobEvent } from './services/jobs/backgroundJobs.js';
import { explainReportById } from './services/explanation.service.js';
import { extractInBackground } from './services/report.service.js';

/** Built once per Lambda instance and reused by later requests. */
const httpHandler = serverless(createApp());

/**
 * Runs one background job to the end. Each job stores its own done/failed status and never throws
 * for a Gemini failure, so AWS does not retry it.
 * @param job - The job sent by `startBackgroundJob`
 */
async function runBackgroundJob(job: BackgroundJob): Promise<void> {
  if (job.type === 'extract') {
    await extractInBackground(job.fileKey, job.report);
    return;
  }
  await explainReportById(job.reportId);
}

/**
 * Lambda handler: background jobs first, everything else is an HTTP request.
 * @param event - Function URL request event, or a background job event
 * @param context - Lambda context
 * @returns The HTTP response, or nothing for a background job
 */
export async function handler(event: unknown, context: unknown): Promise<unknown> {
  if (isBackgroundJobEvent(event)) {
    console.log(JSON.stringify({ level: 'info', message: 'Background job started', type: event.job.type }));
    await runBackgroundJob(event.job);
    return undefined;
  }
  return httpHandler(event as Parameters<typeof httpHandler>[0], context as Parameters<typeof httpHandler>[1]);
}
