/** User-facing wording. Safety wording lives here so it stays the same everywhere. */
export const MESSAGES = {
  DISCLAIMER:
    'This tool explains lab values for general information only. It does not diagnose, prescribe, or replace a doctor. Please talk to your doctor about your results.',
  DEMO_MODE:
    'Demo mode: everything shown is sample data, not your report. Do not use it for any health decision.',
  CRITICAL_TITLE: 'Please see a doctor soon',
  CRITICAL_BODY:
    'These results are in a range that needs prompt medical attention. Contact your doctor today. If you feel unwell, call 112 or go to the nearest emergency department.',
  NOT_ENOUGH_INFORMATION:
    "I don't have enough information from trusted sources to explain this result. Please ask your doctor about it.",
  NOT_ENOUGH_INFORMATION_MANY:
    "I couldn't find enough in trusted sources to explain these results yet. Please ask your doctor about them.",
  CONSENT_LABEL:
    'I understand my report is sent to a third-party AI service (Anthropic) to read and explain it, and is deleted when I delete it or my session ends.',
  NO_REPORT_TITLE: 'No report loaded',
  NO_REPORT_BODY:
    'For your privacy, reports are not saved in your browser, so they are cleared if you refresh or close this page.',
  DELETE_CONFIRM: 'Delete this report and everything explained about it?',
  GENERIC_ERROR: 'Something went wrong. Please try again.',
} as const;
