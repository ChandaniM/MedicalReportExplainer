/** Metadata the API returns for the stored report file. */
export interface UploadedReport {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

/** Text found on one page of a report. */
export interface ParsedPage {
  page: number;
  text: string;
}

/** Contents of the JSON file written next to each stored report. */
export interface ParsedReport extends UploadedReport {
  parsedAt: string;
  /** Text per page. Empty for images, which need OCR to read. */
  pages: ParsedPage[];
}
