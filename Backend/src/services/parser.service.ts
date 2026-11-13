import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { PDF_MIME_TYPE } from '../constants/index.js';
import type { ParsedPage, ParsedReport, UploadedReport } from '../types/report.js';

const JSON_EXTENSION = '.json';
const JSON_INDENT = 2;

/**
 * Pulls the text out of each page of a PDF.
 * @param buffer - PDF file contents
 * @returns Text per page, numbered from 1
 */
async function extractPdfPages(buffer: Buffer): Promise<ParsedPage[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((pageText, index) => ({ page: index + 1, text: pageText.trim() }));
}

/**
 * Reads a stored report from its location, parses it, and writes the result as a JSON file
 * in the same folder, with the same name and a `.json` extension.
 * PDFs get their text per page; images are not read yet (that needs OCR), so `pages` is empty.
 * @param filePath - Where the report file is stored
 * @param report - Metadata of the stored report
 * @returns Path of the JSON file that was written
 * @throws When the file cannot be read, parsed, or written
 */
export async function parseReportFile(filePath: string, report: UploadedReport): Promise<string> {
  const buffer = await readFile(filePath);
  const pages = report.mimeType === PDF_MIME_TYPE ? await extractPdfPages(buffer) : [];

  const parsed: ParsedReport = { ...report, parsedAt: new Date().toISOString(), pages };
  const { dir, name } = path.parse(filePath);
  const jsonPath = path.join(dir, `${name}${JSON_EXTENSION}`);

  await writeFile(jsonPath, JSON.stringify(parsed, null, JSON_INDENT));
  return jsonPath;
}
