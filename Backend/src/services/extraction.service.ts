import type { ExtractedReport, ReportData, UploadedReport } from '../types/report.js';
import { EXTRACTION_PROMPT, EXTRACTION_SCHEMA } from './gemini/extractionPrompt.js';
import { generateJsonFromFile } from './gemini/geminiClient.js';
import { readReportDocument, readReportFile, REPORT_DOCUMENT, writeReportDocument } from './storage.service.js';

/**
 * Reads a stored report's bytes from storage, sends them with the extraction prompt to Gemini
 * (Gemini cannot open a LocalStack URL), and stores the result as the report's extracted JSON.
 * @param fileKey - Storage key of the report file
 * @param report - Metadata of the stored report, copied into the JSON
 * @returns Where the JSON was written, and its contents
 * @throws {GeminiError} When Gemini fails or returns an unusable answer
 */
export async function extractReportFile(fileKey: string, report: UploadedReport): Promise<{ jsonPath: string; extracted: ExtractedReport }> {
  const file = await readReportFile(fileKey);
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
