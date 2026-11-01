'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { AnalysisResult, ExtractedReport } from '@/types/report';

interface ReportSession {
  file: File | null;
  report: ExtractedReport | null;
  analysis: AnalysisResult | null;
  startReport: (file: File, report: ExtractedReport) => void;
  saveAnalysis: (analysis: AnalysisResult) => void;
  clearSession: () => void;
}

const ReportSessionContext = createContext<ReportSession | null>(null);

/**
 * Holds the current report in memory only. Nothing is written to browser storage,
 * so medical data disappears on refresh or when the tab closes.
 * @param props.children - The app tree
 * @returns The context provider
 */
export function ReportSessionProvider({ children }: { children: ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ExtractedReport | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  /** Starts a new session, dropping any earlier analysis. */
  const startReport = useCallback((nextFile: File, nextReport: ExtractedReport) => {
    setFile(nextFile);
    setReport(nextReport);
    setAnalysis(null);
  }, []);

  /** Removes everything about the report from memory. */
  const clearSession = useCallback(() => {
    setFile(null);
    setReport(null);
    setAnalysis(null);
  }, []);

  const value = useMemo(
    () => ({ file, report, analysis, startReport, saveAnalysis: setAnalysis, clearSession }),
    [file, report, analysis, startReport, clearSession],
  );

  return <ReportSessionContext.Provider value={value}>{children}</ReportSessionContext.Provider>;
}

/**
 * Reads the current report session.
 * @returns The session state and its actions
 * @throws {Error} When used outside ReportSessionProvider
 */
export function useReportSession(): ReportSession {
  const session = useContext(ReportSessionContext);
  if (!session) throw new Error('useReportSession must be used inside ReportSessionProvider');
  return session;
}
