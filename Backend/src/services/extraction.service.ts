import { readFile } from 'node:fs/promises';
import type { ExtractedReport, ReportData, UploadedReport } from '../types/report.js';
import { EXTRACTION_PROMPT, EXTRACTION_SCHEMA } from './gemini/extractionPrompt.js';
import { generateJsonFromFile } from './gemini/geminiClient.js';
import { readReportDocument, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

/**
 * Reads a stored report from its location, sends it with the extraction prompt to Gemini,
 * and stores the result as the report's extracted JSON.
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

  const jsonPath = await writeExtractedReport(extracted);
  return { jsonPath, extracted };
}

/**
 * Writes a report's extracted JSON, replacing any previous version.
 * @param extracted - The full extracted report
 * @returns Where it was written
 */
export async function writeExtractedReport(extracted: ExtractedReport): Promise<string> {
  return writeReportDocument(extracted.id, REPORT_DOCUMENT.EXTRACTED, extracted);
}

/**
 * Reads the extracted JSON of a report.
 * @param id - Report id (already validated as a UUID)
 * @returns The extracted report, or null if its JSON does not exist yet
 * @throws When the file exists but cannot be read or parsed
 */
export async function readExtractedReport(id: string): Promise<ExtractedReport | null> {
  return readReportDocument<ExtractedReport>(id, REPORT_DOCUMENT.EXTRACTED);
}
