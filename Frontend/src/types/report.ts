import type { REPORT_STATUS } from '../constants/api';

/** Metadata the API returns for the stored report file. Mirrors Backend/src/types/report.ts. */
export interface UploadedReport {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

/** One test result as printed on the report. Mirrors the backend ReportTest. */
export interface ReportTest {
  section: string | null;
  name: string;
  value: string;
  unit: string | null;
  range: string | null;
  flag: 'HIGH' | 'LOW' | 'ABNORMAL' | null;
}

/** Everything extracted from a report. Mirrors the backend ReportData. */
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

/** The extracted JSON stored for a report. Mirrors the backend ExtractedReport. */
export interface ExtractedReport extends UploadedReport {
  extractedAt: string;
  model: string;
  data: ReportData;
  /** Set when the user saved their edits. */
  editedAt?: string;
}

/** Response of GET /reports/:id: the JSON once ready, otherwise the status. */
export type ReportResult =
  | { id: string; status: typeof REPORT_STATUS.PROCESSING | typeof REPORT_STATUS.FAILED }
  | { id: string; status: typeof REPORT_STATUS.DONE; report: ExtractedReport };
