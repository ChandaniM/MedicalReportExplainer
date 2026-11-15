import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import type { ExtractedReport, ReportData, UploadedReport } from '../types/report.js';
import { EXTRACTION_PROMPT, EXTRACTION_SCHEMA } from './gemini/extractionPrompt.js';
import { generateJsonFromFile } from './gemini/geminiClient.js';

const JSON_EXTENSION = '.json';
const JSON_INDENT = 2;

/**
 * Reads a stored report from its location, sends it with the extraction prompt to Gemini,
 * and writes the result as a JSON file with the same name in the same folder.
 * @param filePath - Where the report file is stored
 * @param report - Metadata of the stored report, copied into the JSON
 * @returns Where the JSON was written, and its contents
 * @throws {GeminiError} When Gemini fails or returns an unusable answer
 */
export async function extractReportFile(filePath: string, report: UploadedReport): Promise<{ jsonPath: string; extracted: ExtractedReport }> {
  const file = await readFile(filePath);
  const result = await generateJsonFromFile<ReportData>({
    file,
    mimeType: report.mimeType,
    prompt: EXTRACTION_PROMPT,
    schema: EXTRACTION_SCHEMA,
  });

  const extracted: ExtractedReport = {
    ...report,
    extractedAt: new Date().toISOString(),
    model: result.model,
    usage: result.usage,
    data: result.data,
  };

  const { dir, name } = path.parse(filePath);
  const jsonPath = path.join(dir, `${name}${JSON_EXTENSION}`);
  await writeFile(jsonPath, JSON.stringify(extracted, null, JSON_INDENT));

  return { jsonPath, extracted };
}

/**
 * Reads the extracted JSON of a report. It is a local file for now; when the JSON moves to
 * S3/LocalStack, only this function (and the write above) needs to change.
 * @param id - Report id (already validated as a UUID)
 * @returns The extracted report, or null if its JSON does not exist yet
 * @throws When the file exists but cannot be read or parsed
 */
export async function readExtractedReport(id: string): Promise<ExtractedReport | null> {
  try {
    const json = await readFile(path.join(config.uploadDir, `${id}${JSON_EXTENSION}`), 'utf8');
    return JSON.parse(json) as ExtractedReport;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}
