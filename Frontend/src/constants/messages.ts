/** All user-facing text for the upload page. */
export const MESSAGES = Object.freeze({
  DROP_TITLE: 'Choose your lab report',
  DROP_HINT: (maxMb: number) => `or drag it here. PDF, JPG, or PNG, up to ${maxMb} MB.`,
  SUBMIT: 'Submit',
  SUBMITTING: 'Sending…',
  SENT: 'File sent.',
  ERROR_REQUIRED: 'Choose a file first',
  ERROR_WRONG_TYPE: 'Only PDF, JPG, or PNG files are allowed',
  ERROR_TOO_LARGE: (maxMb: number) => `File must be ${maxMb} MB or smaller`,
  ERROR_NETWORK: 'Could not reach the server. Try again.',
  ERROR_GENERIC: 'Something went wrong. Please refresh the page.',
});
