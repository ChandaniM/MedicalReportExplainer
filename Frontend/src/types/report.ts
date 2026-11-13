/** Metadata the API returns for the stored report file. Mirrors Backend/src/types/report.ts. */
export interface UploadedReport {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}
