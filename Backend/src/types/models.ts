import type { JobType, ReportStatus } from '../constants/index.js';

export type Sex = 'male' | 'female' | 'other';
export type Flag = 'critical_low' | 'low' | 'normal' | 'high' | 'critical_high' | 'unknown';
export type SeeDoctor = 'none' | 'routine' | 'soon' | 'urgent';

/** A user as returned to clients. Never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  sex: Sex | null;
  dateOfBirth: string | null;
  createdAt: string;
}

export interface UserWithHash extends PublicUser {
  passwordHash: string;
}

export interface Report {
  id: string;
  status: ReportStatus;
  fileKey: string;
  fileMime: string;
  originalFilename: string | null;
  labName: string | null;
  reportDate: string | null;
  errorMessage: string | null;
  failedStep: JobType | null;
  createdAt: string;
  updatedAt: string;
}

/** A report as returned to clients. The storage key stays on the server. */
export type PublicReport = Omit<Report, 'fileKey'>;

export interface ReportListItem {
  id: string;
  status: ReportStatus;
  labName: string | null;
  reportDate: string | null;
  createdAt: string;
  flaggedCount: number;
}

export interface TestResult {
  id: string;
  position: number;
  name: string;
  rawName: string;
  testCode: string | null;
  value: string;
  unit: string;
  referenceRange: string;
  flagOnReport: string | null;
  confidence: number | null;
  page: number | null;
  userEdited: boolean;
  flag: Flag | null;
}

export interface Source {
  name: string;
  url: string;
}

export interface Explanation {
  id: string;
  testResultId: string | null;
  kind: 'test' | 'summary';
  flag: Flag | null;
  title: string;
  body: string;
  tips: string[];
  doctorQuestions: string[];
  seeDoctor: SeeDoctor;
  sources: Source[];
  generatedBy: 'ai' | 'template';
  createdAt: string;
}

/** A test row as the user submits it on the review screen. */
export interface TestInput {
  id?: string;
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
}
