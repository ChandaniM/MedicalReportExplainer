import { MEDLINEPLUS_ORIGIN } from './medlineplusParser.js';

/**
 * Downloads MedlinePlus pages politely. Shared by the local collector (npm run kb:collect) and
 * the AWS Lambda (lambda/kb-refresh), so both behave the same. Has no app config, on purpose.
 */

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 3000;
/** Plain, generic User-Agent (no personal details). */
export const USER_AGENT = 'medical-report-explainer-kb/0.1';
/** Wait between page downloads, so MedlinePlus is never hammered. */
export const DELAY_BETWEEN_REQUESTS_MS = 1000;

/**
 * Waits a number of milliseconds.
 * @param ms - How long to wait
 */
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Downloads one MedlinePlus page as text, retrying network errors and 5xx answers.
 * @param pagePath - Path under medlineplus.gov, e.g. "/lab-tests/"
 * @returns The HTML
 * @throws {Error} When the page cannot be downloaded (4xx, or still failing after retries)
 */
export async function fetchMedlinePlusPage(pagePath: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await fetch(`${MEDLINEPLUS_ORIGIN}${pagePath}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.ok) return await res.text();
      if (res.status < 500) throw new Error(`HTTP ${res.status}`);
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('HTTP 4')) throw err;
      lastError = err;
    }
    if (attempt < MAX_ATTEMPTS) await sleep(RETRY_DELAY_MS * attempt);
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
