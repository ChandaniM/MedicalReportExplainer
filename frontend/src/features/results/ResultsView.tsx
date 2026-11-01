'use client';

import { Disclaimer } from '@/components/Disclaimer';
import { NoReportState } from '@/components/NoReportState';
import { ProgressSteps } from '@/components/ProgressSteps';
import { useReportSession } from '@/context/ReportSessionContext';
import { ChatPanel } from '@/features/chat/ChatPanel';
import { buildSummary, filterByStatus, getAllTests } from '@/utils/analysis';

import { CriticalBanner } from './CriticalBanner';
import { ExplanationCard } from './ExplanationCard';
import { PanelTable } from './PanelTable';
import { ResultsActions } from './ResultsActions';

const CRITICAL_ONLY = ['CRITICAL'] as const;
const UNKNOWN_ONLY = ['UNKNOWN'] as const;

/**
 * The results step: urgent guidance, summary, tables, explanations, doctor questions,
 * and chat. `ChatPanel` is keyed by report so one report's chat never reaches the next.
 * @returns The results screen, or an empty state when no analysis is loaded
 */
export function ResultsView() {
  const { analysis } = useReportSession();
  if (!analysis) return <NoReportState />;

  const tests = getAllTests(analysis);
  const notComparedCount = filterByStatus(tests, UNKNOWN_ONLY).length;

  return (
    <div className="space-y-8">
      <div>
        <ProgressSteps current="Results" />
        <h1 className="text-2xl font-bold">Your results explained</h1>
        <p className="mt-1 text-lg">{buildSummary(tests)}</p>
        {notComparedCount > 0 && (
          <p className="mt-1 text-ink-muted">
            {notComparedCount} could not be compared to a range. Please ask your doctor about{' '}
            {notComparedCount === 1 ? 'it' : 'them'}.
          </p>
        )}
      </div>

      <CriticalBanner tests={filterByStatus(tests, CRITICAL_ONLY)} />
      <Disclaimer />

      <section aria-labelledby="all-results" className="space-y-5">
        <h2 id="all-results" className="text-xl font-bold">All results</h2>
        {analysis.panels.map((panel) => (
          <PanelTable key={panel.name} panel={panel} />
        ))}
      </section>

      {analysis.explanations.length > 0 && (
        <section aria-labelledby="explanations" className="space-y-3">
          <h2 id="explanations" className="text-xl font-bold">What these results mean</h2>
          {analysis.explanations.map((explanation) => (
            <ExplanationCard key={explanation.testId} explanation={explanation} />
          ))}
        </section>
      )}

      {analysis.doctorQuestions.length > 0 && (
        <section aria-labelledby="doctor-questions">
          <h2 id="doctor-questions" className="mb-2 text-xl font-bold">Questions to ask your doctor</h2>
          <ul className="list-inside list-disc rounded-lg border border-line bg-surface p-4">
            {analysis.doctorQuestions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </section>
      )}

      <ChatPanel key={analysis.reportId} reportId={analysis.reportId} />
      <ResultsActions reportId={analysis.reportId} />
    </div>
  );
}
