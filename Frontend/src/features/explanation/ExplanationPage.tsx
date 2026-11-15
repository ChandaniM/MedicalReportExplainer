import { useState } from 'react';
import { StatusMessage } from '../../components/StatusMessage';
import { DIET, REPORT_STATUS, TEST_STATUS } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useExplanationResult } from '../../hooks/useExplanationResult';
import type { Diet, Explanation, TestStatus } from '../../types/explanation';
import type { UploadedReport } from '../../types/report';
import { DietToggle } from './DietToggle';
import { OtherResults } from './OtherResults';
import { TestExplanationCard } from './TestExplanationCard';

const TITLE_ID = 'explanation-title';
const ATTENTION_STATUSES: TestStatus[] = [TEST_STATUS.HIGH, TEST_STATUS.LOW, TEST_STATUS.ABNORMAL];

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
    if (error) return <StatusMessage error text={error.message} />;
    if (timedOut) return <StatusMessage error text={MESSAGES.ERROR_EXPLANATION_TIMEOUT} />;
    if (data?.status === REPORT_STATUS.FAILED) return <StatusMessage error text={MESSAGES.ERROR_EXPLANATION_FAILED} />;
    if (data?.status !== REPORT_STATUS.DONE) return <StatusMessage text={MESSAGES.EXPLAINING_WAIT} />;
    return <ExplanationContent explanation={data.explanation} />;
  };

  return (
    <section className="review" aria-labelledby={TITLE_ID}>
      <header className="review__header">
        <div>
          <h1 id={TITLE_ID} className="review__title">{MESSAGES.EXPLANATION_TITLE}</h1>
          <p className="review__file">{report.originalName}</p>
        </div>
        <button type="button" className="button-secondary" onClick={onEdit}>
          {MESSAGES.EDIT_REPORT}
        </button>
      </header>
      {renderContent()}
    </section>
  );
}

/**
 * The explanation itself, once it is ready.
 * @param props.explanation - The explanation from the backend
 * @returns Summary, attention cards, other results, questions, and the safety note
 */
function ExplanationContent({ explanation }: { explanation: Explanation }) {
  const [diet, setDiet] = useState<Diet>(DIET.VEGETARIAN);
  const attention = explanation.tests.filter((test) => ATTENTION_STATUSES.includes(test.status));
  const others = explanation.tests.filter((test) => !ATTENTION_STATUSES.includes(test.status));
  const hasFood = attention.some((test) => test.foodSuggestions.vegetarian.length + test.foodSuggestions.nonVegetarian.length > 0);

  return (
    <div className="review__cards">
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

      <p className="disclaimer">{explanation.disclaimer}</p>
    </div>
  );
}
