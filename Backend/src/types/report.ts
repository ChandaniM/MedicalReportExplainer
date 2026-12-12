import type { REPORT_STATUS } from '../constants/index.js';
import type { TokenUsage } from '../services/gemini/geminiClient.js';

/** Metadata the API returns for the stored report file. */
export interface UploadedReport {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

/** One test result as printed on the report. Mirrors EXTRACTION_SCHEMA. */
export interface ReportTest {
  section: string | null;
  name: string;
  value: string;
  unit: string | null;
  range: string | null;
  /** Only set when the report itself marks the result. */
  flag: 'HIGH' | 'LOW' | 'ABNORMAL' | null;
}

/** Everything Gemini extracts from a report. Mirrors EXTRACTION_SCHEMA. */
export interface ReportData {
  patient: { name: string | null; age: string | null; sex: string | null; patientId: string | null };
  report: {
    lab: string | null;
    reportType: string | null;
    collectedOn: string | null;
    reportedOn: string | null;
    doctor: string | null;
  };
  tests: ReportTest[];
  notes: string[];
}

/** Contents of the JSON file written next to each stored report. */
export interface ExtractedReport extends UploadedReport {
  extractedAt: string;
  model: string;
  usage: TokenUsage;
  data: ReportData;
  /** Set when the user saved their edits. */
  editedAt?: string;
}

/** What GET /reports/:id returns: the extracted JSON once ready, otherwise where it stands. */
export type ReportResult =
  | { id: string; status: typeof REPORT_STATUS.PROCESSING | typeof REPORT_STATUS.FAILED }
  | { id: string; status: typeof REPORT_STATUS.DONE; report: ExtractedReport };
