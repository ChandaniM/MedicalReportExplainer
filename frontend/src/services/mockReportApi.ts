import type {
  AnalysisResult,
  AnalyzedTest,
  ChatReply,
  Explanation,
  ExtractedReport,
  ExtractedTest,
  ReportApi,
  TestPanel,
  TestStatus,
} from '@/types/report';

/*
 * Demo-mode stand-in for the backend, used only until the real API exists.
 * Everything here is sample data, and the status check below is a rough placeholder
 * so edits on the review screen visibly change the result. The real rule engine lives
 * in the backend. The UI shows a demo banner whenever this client is active.
 */

const MOCK_DELAY_MS = 700;
const OTHER_PANEL = 'Other';
const MOCK_POTASSIUM_CRITICAL_BELOW = 2.5;
const REFUSED_QUESTION_PATTERN = /cancer|diagnos|medicine|tablet|dose|prescri/i;

const SAMPLE_TESTS: ExtractedTest[] = [
  { id: 'hb', name: 'Hemoglobin', value: '10.2', unit: 'g/dL', referenceRange: '13.0 - 17.0' },
  { id: 'mcv', name: 'MCV', value: '72', unit: 'fL', referenceRange: '80 - 100' },
  { id: 'ldl', name: 'LDL Cholesterol', value: '162', unit: 'mg/dL', referenceRange: '< 100' },
  { id: 'hdl', name: 'HDL Cholesterol', value: '52', unit: 'mg/dL', referenceRange: '> 40' },
  { id: 'k', name: 'Potassium', value: '2.4', unit: 'mmol/L', referenceRange: '3.5 - 5.1' },
  { id: 'glu', name: 'Fasting Glucose', value: '92', unit: 'mg/dL', referenceRange: '70 - 100' },
  { id: 'uprot', name: 'Urine Protein', value: 'Trace', unit: '', referenceRange: 'Negative' },
];

const PANEL_BY_TEST: Record<string, string> = {
  hemoglobin: 'Complete blood count',
  mcv: 'Complete blood count',
  'ldl cholesterol': 'Lipid profile',
  'hdl cholesterol': 'Lipid profile',
  potassium: 'Kidney and electrolytes',
  'fasting glucose': 'Diabetes',
  'urine protein': 'Urine routine',
};

const SAMPLE_LDL_EXPLANATION = {
  whatItMeasures:
    'LDL is often called "bad" cholesterol. This test measures how much of it is in your blood.',
  whatItCanMean:
    'A higher LDL level can add to the build-up of fatty deposits in the arteries over time. Your doctor looks at it together with your other results.',
  commonCauses: ['Foods high in saturated fat', 'Low physical activity', 'Family history'],
  citations: [
    {
      title: 'LDL: The "Bad" Cholesterol',
      source: 'MedlinePlus',
      url: 'https://medlineplus.gov/ldlthebadcholesterol.html',
    },
  ],
};

/**
 * Waits briefly so loading states are visible in demo mode.
 * @returns A promise that resolves after the mock delay
 */
function simulateLatency(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
}

/**
 * Parses a printed range into bounds for the placeholder status check.
 * @param range - Range text such as "10 - 20", "< 200" or "> 40"
 * @returns The numeric bounds, or null if the range is not numeric
 */
function parseRange(range: string): { low: number; high: number } | null {
  const between = range.match(/([\d.]+)\s*-\s*([\d.]+)/);
  if (between) return { low: Number(between[1]), high: Number(between[2]) };
  const upper = range.match(/<\s*([\d.]+)/);
  if (upper) return { low: -Infinity, high: Number(upper[1]) };
  const lower = range.match(/>\s*([\d.]+)/);
  if (lower) return { low: Number(lower[1]), high: Infinity };
  return null;
}

/**
 * Placeholder status for demo mode only.
 * @param test - The reviewed test
 * @returns A sample status
 */
function mockStatus(test: ExtractedTest): TestStatus {
  const value = Number(test.value);
  const range = parseRange(test.referenceRange);
  if (Number.isNaN(value)) {
    const isExpected = test.value.toLowerCase() === test.referenceRange.toLowerCase();
    return test.referenceRange ? (isExpected ? 'NORMAL' : 'ABNORMAL') : 'UNKNOWN';
  }
  if (!range) return 'UNKNOWN';
  if (test.name.toLowerCase() === 'potassium' && value < MOCK_POTASSIUM_CRITICAL_BELOW) return 'CRITICAL';
  if (value < range.low) return 'LOW';
  if (value > range.high) return 'HIGH';
  return 'NORMAL';
}

/**
 * Groups analyzed tests into panels, keeping first-seen order.
 * @param tests - The analyzed tests
 * @returns The panels
 */
function groupIntoPanels(tests: AnalyzedTest[]): TestPanel[] {
  const panels = new Map<string, AnalyzedTest[]>();
  for (const test of tests) {
    const name = PANEL_BY_TEST[test.name.toLowerCase()] ?? OTHER_PANEL;
    panels.set(name, [...(panels.get(name) ?? []), test]);
  }
  return [...panels].map(([name, panelTests]) => ({ name, tests: panelTests }));
}

/**
 * Builds a sample explanation. Only LDL has content, so the empty-knowledge-base
 * fallback is visible for every other test.
 * @param test - An analyzed test outside its range
 * @returns The sample explanation
 */
function mockExplanation(test: AnalyzedTest): Explanation {
  const base = { testId: test.id, testName: test.name, status: test.status };
  if (test.name.toLowerCase() === 'ldl cholesterol') {
    return { ...base, ...SAMPLE_LDL_EXPLANATION, insufficientContext: false };
  }
  return {
    ...base,
    whatItMeasures: '',
    whatItCanMean: '',
    commonCauses: [],
    citations: [],
    insufficientContext: true,
  };
}

/** Sample implementation of the report API. */
export const mockReportApi: ReportApi = {
  /**
   * Ignores the file and returns the sample report.
   * @returns The sample extracted report
   */
  async uploadReport(): Promise<ExtractedReport> {
    await simulateLatency();
    return {
      reportId: crypto.randomUUID(),
      tests: SAMPLE_TESTS,
      warnings: ['Sample warning: part of the page looked blurry. Please check the values below.'],
    };
  },

  /**
   * Builds a sample analysis from the reviewed tests.
   * @param reportId - The sample report id
   * @param tests - The reviewed tests
   * @returns The sample analysis
   */
  async analyzeReport(reportId: string, tests: ExtractedTest[]): Promise<AnalysisResult> {
    await simulateLatency();
    const analyzed = tests.map((test) => ({ ...test, status: mockStatus(test) }));
    const flagged = analyzed.filter((test) => test.status !== 'NORMAL' && test.status !== 'UNKNOWN');
    return {
      reportId,
      panels: groupIntoPanels(analyzed),
      explanations: flagged.map(mockExplanation),
      doctorQuestions: flagged.map((test) => `What could explain my ${test.name} result?`),
    };
  },

  /**
   * Returns a canned reply, declining diagnosis and medicine questions.
   * @param _reportId - Unused in demo mode
   * @param message - The user's question
   * @returns The sample reply
   */
  async sendChatMessage(_reportId: string, message: string): Promise<ChatReply> {
    await simulateLatency();
    if (REFUSED_QUESTION_PATTERN.test(message)) {
      return {
        message: "I can't diagnose conditions or suggest medicines. Please ask your doctor about this.",
        citations: [],
        refused: true,
      };
    }
    return {
      message: 'This is a sample reply. Real answers will come from trusted medical sources.',
      citations: [],
      refused: false,
    };
  },

  /** Nothing is stored in demo mode, so there is nothing to delete. */
  async deleteReport(): Promise<void> {
    await simulateLatency();
  },
};
