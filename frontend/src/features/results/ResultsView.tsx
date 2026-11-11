'use client';

import { Disclaimer } from '@/components/Disclaimer';
import { NoReportState } from '@/components/NoReportState';
import { ProgressSteps } from '@/components/ProgressSteps';
import { useReportSession } from '@/context/ReportSessionContext';
import { ChatPanel } from '@/features/chat/ChatPanel';
import { buildSummary, filterByStatus, getAllTests } from '@/utils/analysis';

import { CriticalBanner } from './CriticalBanner';
import { DoctorQuestions } from './DoctorQuestions';
import { ExplanationList } from './ExplanationList';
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
    <div className="space-y-16">
      <div>
        <ProgressSteps current="Results" />
        <h1 className="text-4xl sm:text-5xl">Your results explained</h1>
        <p className="mt-4 text-xl">{buildSummary(tests)}</p>
        {notComparedCount > 0 && (
          <p className="mt-2 text-ink-muted">
            {notComparedCount} could not be compared to a range. Please ask your doctor about{' '}
            {notComparedCount === 1 ? 'it' : 'them'}.
          </p>
        )}
        <div className="mt-8">
          <Disclaimer />
        </div>
      </div>

      <CriticalBanner tests={filterByStatus(tests, CRITICAL_ONLY)} />

      <section aria-labelledby="all-results">
        <h2 id="all-results" className="mb-8 text-3xl">All results</h2>
        <div className="space-y-10">
          {analysis.panels.map((panel) => (
            <PanelTable key={panel.name} panel={panel} />
          ))}
        </div>
      </section>

      {analysis.explanations.length > 0 && <ExplanationList explanations={analysis.explanations} />}

      <DoctorQuestions questions={analysis.doctorQuestions} />

      <ChatPanel key={analysis.reportId} reportId={analysis.reportId} />
      <ResultsActions reportId={analysis.reportId} />
    </div>
  );
}
