/** All user-facing text for the upload page. */
export const MESSAGES = Object.freeze({
  DROP_TITLE: 'Choose your lab report',
  DROP_HINT: (maxMb: number) => `or drag it here. PDF, JPG, or PNG, up to ${maxMb} MB.`,
  SUBMIT: 'Submit',
  SUBMITTING: 'Sending…',
  READING: 'Reading your report…',
  EXTRACTED_LABEL: 'Extracted data',
  ERROR_EXTRACTION_FAILED: 'We could not read this report. Try uploading it again.',
  ERROR_EXTRACTION_TIMEOUT: 'Reading the report is taking too long. Try again later.',
  ERROR_REQUIRED: 'Choose a file first',
  ERROR_WRONG_TYPE: 'Only PDF, JPG, or PNG files are allowed',
  ERROR_TOO_LARGE: (maxMb: number) => `File must be ${maxMb} MB or smaller`,
  ERROR_NETWORK: 'Could not reach the server. Try again.',
  ERROR_GENERIC: 'Something went wrong. Please refresh the page.',
});
