/**
 * Records the README demo: sign up, upload the sample report, review it, explain it, ask a question.
 * Drives the app running in Docker (docker compose up) and saves a video to tools/demo/out/.
 * Uses only the fictional sample report in samples/. See "Recording the demo" in README.md.
 *
 * APP_URL: where the app is, seen from this container (default http://frontend, the compose service).
 */
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const APP_URL = process.env.APP_URL ?? 'http://frontend';
const OUT_DIR = 'tools/demo/out';
const VIEWPORT = { width: 1280, height: 800 };
const SAMPLE_PDF = 'samples/sample-lab-report.pdf';
/** Gemini needs time to read and explain the report. */
const AI_TIMEOUT_MS = 180_000;
const TYPING_DELAY_MS = 45;

/**
 * Waits a little, so a viewer can follow what changed.
 * @param page - The page
 * @param ms - How long
 */
const pause = (page, ms) => page.waitForTimeout(ms);

/**
 * Scrolls the page down gently, in small steps, so the recording is easy to watch.
 * @param page - The page
 * @param pixels - How far to scroll
 */
async function smoothScroll(page, pixels) {
  const step = 40;
  for (let done = 0; done < pixels; done += step) {
    await page.mouse.wheel(0, step);
    await page.waitForTimeout(35);
  }
}

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: OUT_DIR, size: VIEWPORT }, deviceScaleFactor: 1 });
const page = await context.newPage();
const step = (text) => console.log(`${new Date().toISOString().slice(11, 19)}  ${text}`);

// 1. Create an account (each run uses a new demo email).
step('open the app');
await page.goto(APP_URL);
await page.getByRole('button', { name: /create an account/i }).click();
await pause(page, 600);
await page.getByLabel('Email').pressSequentially(`demo-${Date.now()}@example.com`, { delay: TYPING_DELAY_MS });
await page.getByLabel('Password').pressSequentially('demo-password-123', { delay: TYPING_DELAY_MS });
await pause(page, 400);
await page.getByRole('button', { name: 'Create account' }).click();

// 2. Upload the sample report.
step('upload the sample report');
await page.getByLabel(/choose your lab report/i).setInputFiles(SAMPLE_PDF);
await pause(page, 900);
await page.getByRole('button', { name: 'Submit' }).click();

// 3. Review what was read from the report.
step('wait for the report to be read');
await page.getByRole('button', { name: 'Explain my report' }).waitFor({ timeout: AI_TIMEOUT_MS });
await pause(page, 1500);
await smoothScroll(page, 700);
await pause(page, 1200);

// 4. Explain it.
step('explain the report');
await page.getByRole('button', { name: 'Explain my report' }).click();
await page.getByRole('heading', { name: 'Summary' }).waitFor({ timeout: AI_TIMEOUT_MS });
await pause(page, 2500);
await smoothScroll(page, 1400);
await pause(page, 1500);
await smoothScroll(page, 1400);
await pause(page, 1500);

// 5. Ask a question about the report.
step('ask a question');
const question = page.getByLabel('Your question');
await question.scrollIntoViewIfNeeded();
await question.pressSequentially('What foods can help my low vitamin D?', { delay: TYPING_DELAY_MS });
await page.getByRole('button', { name: 'Ask' }).click();
await page.locator('.chat__message--assistant').first().waitFor({ timeout: AI_TIMEOUT_MS });
await page.locator('.chat__message--assistant').first().scrollIntoViewIfNeeded();
await smoothScroll(page, 300);
await pause(page, 4000);

step('done');
await context.close();
await browser.close();

// Give the video a fixed name.
const [video] = (await readdir(OUT_DIR)).filter((file) => file.endsWith('.webm'));
await rename(path.join(OUT_DIR, video), path.join(OUT_DIR, 'demo.webm'));
console.log(`Saved ${OUT_DIR}/demo.webm`);
