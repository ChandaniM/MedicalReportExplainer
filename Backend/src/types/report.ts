/** Metadata the API returns for the stored report file. */
export interface UploadedReport {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

/** Text and tables found on one page of a report. */
export interface ParsedPage {
  page: number;
  text: string;
  /** Each table is a list of rows; each row is a list of cell strings. */
  tables: string[][][];
}

/** Contents of the JSON file the Python parser writes next to each stored report. */
export interface ParsedReport extends UploadedReport {
  parsedAt: string;
  parser: string;
  /** One entry per PDF page. Empty for images, which need OCR to read. */
  pages: ParsedPage[];
}
