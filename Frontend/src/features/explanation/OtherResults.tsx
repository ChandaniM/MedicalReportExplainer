import { SourceList } from '../../components/SourceList';
import { MESSAGES } from '../../constants/messages';
import type { ExplainedTest } from '../../types/explanation';
import { StatusBadge } from './StatusBadge';

/**
 * Compact list of results that do not need attention (normal, or not checked),
 * each with its value and a short note on what it means.
 * @param props.tests - The tests to list
 * @returns The card, or nothing when there are none
 */
export function OtherResults({ tests }: { tests: ExplainedTest[] }) {
  if (tests.length === 0) return null;
  return (
    <section className="card" aria-labelledby="other-results-title">
      <h2 id="other-results-title" className="card__heading">{MESSAGES.OTHER_RESULTS_TITLE}</h2>
      <ul className="others">
        {tests.map((test, index) => (
          // Names can repeat across sections and the list never changes order, so name + index is stable.
          <li key={`${test.name}-${index}`} className="others__item">
            <div className="others__top">
              <span className="others__name">{test.name}</span>
              <span className="others__value">{test.value}{test.unit ? ` ${test.unit}` : ''}</span>
              <StatusBadge status={test.status} sensitive={Boolean(test.sensitive)} />
            </div>
            {test.sensitive ? (
              <p className="others__note">{test.whatThisMeans}</p>
            ) : test.hasTrustedSource ? (
              (test.whatThisMeans || test.whatItMeasures) && <p className="others__note">{test.whatItMeasures} {test.whatThisMeans}</p>
            ) : (
              <p className="others__note">{MESSAGES.NO_TRUSTED_SOURCE}</p>
            )}
            <SourceList sources={test.sources} />
          </li>
        ))}
      </ul>
    </section>
  );
}
