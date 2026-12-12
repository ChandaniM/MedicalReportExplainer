import { useState } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { ErrorCard, LoadingCard } from '../../components/StateCard';
import { DIET, REPORT_STATUS, SENSITIVE_RESULT, TEST_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useExplanationResult } from '../../hooks/useExplanationResult';
import type { Diet, ExplainedTest, Explanation, TestStatus } from '../../types/explanation';
import type { UploadedReport } from '../../types/report';
import { AskQuestion } from './AskQuestion';
import { DietToggle } from './DietToggle';
import { OtherResults } from './OtherResults';
import { TestExplanationCard } from './TestExplanationCard';

const TITLE_ID = 'explanation-title';
const EXPLANATION_STEP = 3;
const ATTENTION_STATUSES: TestStatus[] = [TEST_STATUS.HIGH, TEST_STATUS.LOW, TEST_STATUS.ABNORMAL];

/**
 * Tells whether a result goes under "Needs attention": high, low or abnormal, or a flagged
 * sensitive result (e.g. a reactive screening test), whatever its status.
 * @param test - One explained test
 * @returns True when the result needs attention
 */
function needsAttention(test: ExplainedTest): boolean {
  return ATTENTION_STATUSES.includes(test.status) || test.sensitive?.result === SENSITIVE_RESULT.FLAGGED;
}

interface ExplanationPageProps {
  /** The report being explained. */
  report: UploadedReport;
  /** Goes back to the review page to edit the data. */
  onEdit: () => void;
}

/**
 * Third page: waits for the explanation, then shows the summary, results that need
 * attention (with food and habit tips), the other results, questions for the doctor,
 * and the safety note.
 * @returns The explanation page
 */
export function ExplanationPage({ report, onEdit }: ExplanationPageProps) {
  const { data, error, timedOut } = useExplanationResult(report.id);

  /** Picks what to show below the header for the current state. */
  const renderContent = () => {
    if (error) return <ErrorCard text={error.message} />;
    if (timedOut) return <ErrorCard text={MESSAGES.ERROR_EXPLANATION_TIMEOUT} />;
    if (data?.status === REPORT_STATUS.FAILED) return <ErrorCard text={MESSAGES.ERROR_EXPLANATION_FAILED} />;
    if (data?.status !== REPORT_STATUS.DONE) return <LoadingCard title={MESSAGES.EXPLAINING_WAIT} hint={MESSAGES.EXPLAINING_HINT} />;
    return <ExplanationContent reportId={report.id} explanation={data.explanation} />;
  };

  return (
    <section className="review" aria-labelledby={TITLE_ID}>
      <PageHeader
        title={MESSAGES.EXPLANATION_TITLE}
        titleId={TITLE_ID}
        fileName={report.originalName}
        step={EXPLANATION_STEP}
        actionLabel={MESSAGES.EDIT_REPORT}
        onAction={onEdit}
      />
      {renderContent()}
    </section>
  );
}

/**
 * The explanation itself, once it is ready.
 * @param props.reportId - Report id, used for questions
 * @param props.explanation - The explanation from the backend
 * @returns Safety note, summary, attention cards, other results, questions for the doctor, and the question box
 */
function ExplanationContent({ reportId, explanation }: { reportId: string; explanation: Explanation }) {
  const [diet, setDiet] = useState<Diet>(DIET.VEGETARIAN);
  // Urgent (critical) results first; otherwise report order.
  const attention = explanation.tests
    .filter(needsAttention)
    .sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)));
  const urgent = attention.filter((test) => test.urgent);
  const others = explanation.tests.filter((test) => !needsAttention(test));
  const hasFood = attention.some((test) => test.foodSuggestions.vegetarian.length + test.foodSuggestions.nonVegetarian.length > 0);

  return (
    <div className="review__cards">
      {urgent.length > 0 && (
        <section className="urgent" role="alert" aria-labelledby="urgent-title">
          <h2 id="urgent-title" className="urgent__title">{MESSAGES.URGENT_TITLE}</h2>
          <ul className="urgent__list">
            {urgent.map((test, index) => (
              <li key={`${test.name}-${index}`}>
                {test.name}: {test.value}
                {test.unit ? ` ${test.unit}` : ''}
              </li>
            ))}
          </ul>
          <p className="urgent__text">{MESSAGES.URGENT_TEXT}</p>
          <p className="urgent__text urgent__text--strong">{MESSAGES.URGENT_EMERGENCY}</p>
        </section>
      )}
      <p className="notice" role="note">
        <svg className="notice__icon" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 11v5M12 8h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <span>{explanation.disclaimer}</span>
      </p>

      <section className="card card--summary" aria-labelledby="summary-title">
        <h2 id="summary-title" className="card__heading">{MESSAGES.SUMMARY_TITLE}</h2>
        <p className="summary">{explanation.summary}</p>
      </section>

      {attention.length > 0 && (
        <section className="attention" aria-labelledby="attention-title">
          <div className="attention__header">
            <h2 id="attention-title" className="section-title">{MESSAGES.ATTENTION_TITLE}</h2>
            {hasFood && <DietToggle value={diet} onChange={setDiet} />}
          </div>
          {attention.map((test, index) => (
            // Names can repeat across sections and the list never changes order, so name + index is stable.
            <TestExplanationCard key={`${test.name}-${index}`} test={test} diet={diet} />
          ))}
        </section>
      )}

      <OtherResults tests={others} />

      {explanation.questionsForDoctor.length > 0 && (
        <section className="card" aria-labelledby="questions-title">
          <h2 id="questions-title" className="card__heading">{MESSAGES.QUESTIONS_TITLE}</h2>
          <ol className="bullets">
            {explanation.questionsForDoctor.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
        </section>
      )}

      <AskQuestion reportId={reportId} />
    </div>
  );
}
