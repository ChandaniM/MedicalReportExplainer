/**
 * Turns samples/sample-lab-report.html (a fictional patient) into samples/sample-lab-report.pdf.
 * Run inside the Playwright image from the project root: see "Recording the demo" in README.md.
 */
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`file://${process.cwd()}/samples/sample-lab-report.html`);
await page.pdf({ path: 'samples/sample-lab-report.pdf', format: 'A4', printBackground: true });
await browser.close();
console.log('Wrote samples/sample-lab-report.pdf');
