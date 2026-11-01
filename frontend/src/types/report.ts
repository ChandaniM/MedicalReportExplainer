/** Status assigned by the backend rule engine. */
export type TestStatus = 'LOW' | 'NORMAL' | 'HIGH' | 'ABNORMAL' | 'CRITICAL' | 'UNKNOWN';

/** One test as read from the report. Values stay raw text ("10.2", "Trace", "< 200"). */
export interface ExtractedTest {
  id: string;
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
}

export interface ExtractedReport {
  reportId: string;
  tests: ExtractedTest[];
  /** Reading problems to show the user, such as a blurry photo. */
  warnings: string[];
}

export interface AnalyzedTest extends ExtractedTest {
  status: TestStatus;
}

export interface TestPanel {
  name: string;
  tests: AnalyzedTest[];
}

export interface Citation {
  title: string;
  source: string;
  url: string;
}

export interface Explanation {
  testId: string;
  testName: string;
  status: TestStatus;
  whatItMeasures: string;
  whatItCanMean: string;
  commonCauses: string[];
  citations: Citation[];
  /** True when the knowledge base could not answer. */
  insufficientContext: boolean;
}

export interface AnalysisResult {
  reportId: string;
  panels: TestPanel[];
  explanations: Explanation[];
  doctorQuestions: string[];
}

export type ChatRole = 'user' | 'assistant';

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

export interface ChatReply {
  message: string;
  citations: Citation[];
  /** True when the question asked for a diagnosis or medicine and was declined. */
  refused: boolean;
}

/** Operations the UI needs from the backend. Implemented by HTTP and demo clients. */
export interface ReportApi {
  uploadReport(file: File): Promise<ExtractedReport>;
  analyzeReport(reportId: string, tests: ExtractedTest[]): Promise<AnalysisResult>;
  sendChatMessage(reportId: string, message: string, history: ChatTurn[]): Promise<ChatReply>;
  deleteReport(reportId: string): Promise<void>;
}
