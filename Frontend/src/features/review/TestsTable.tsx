import { Fragment } from 'react';
import { MESSAGES } from '../../constants/messages';
import type { ReportTest } from '../../types/report';
import { FLAG_LABEL, FLAG_OPTIONS, TEST_TEXT_COLUMNS } from './reviewFields';

interface TestsTableProps {
  tests: ReportTest[];
  /** Called with the row index and the changed fields on every edit. */
  onChange: (index: number, changes: Partial<ReportTest>) => void;
}

/**
 * Editable table of test results, grouped under their report section.
 * On small screens each row becomes a stacked card (see `.tests` in global.css).
 * @returns The tests card
 */
export function TestsTable({ tests, onChange }: TestsTableProps) {
  return (
    <fieldset className="card">
      <legend className="card__title">{MESSAGES.TESTS_TITLE}</legend>
      {tests.length === 0 ? (
        <p className="card__empty">{MESSAGES.TESTS_EMPTY}</p>
      ) : (
        <table className="tests">
          <thead>
            <tr>
              {TEST_TEXT_COLUMNS.map(({ key, label }) => (
                <th key={key} scope="col">{label}</th>
              ))}
              <th scope="col">{FLAG_LABEL}</th>
            </tr>
          </thead>
          <tbody>
            {tests.map((test, index) => {
              const startsSection = test.section && test.section !== tests[index - 1]?.section;
              const rowName = test.name || `${MESSAGES.TEST_FALLBACK_NAME} ${index + 1}`;
              return (
                // The list is never reordered, added to, or removed from, so the index is a stable key.
                <Fragment key={index}>
                  {startsSection && (
                    <tr className="tests__section">
                      <th colSpan={TEST_TEXT_COLUMNS.length + 1} scope="colgroup">{test.section}</th>
                    </tr>
                  )}
                  <tr className={test.flag ? 'tests__row tests__row--flagged' : 'tests__row'}>
                    {TEST_TEXT_COLUMNS.map(({ key, label }) => (
                      <td key={key} data-label={label} className={`tests__cell--${key}`}>
                        <input
                          className="input input--compact"
                          aria-label={`${rowName} ${label.toLowerCase()}`}
                          value={test[key] ?? ''}
                          onChange={(event) => onChange(index, { [key]: event.target.value })}
                        />
                      </td>
                    ))}
                    <td data-label={FLAG_LABEL}>
                      <select
                        className="input input--compact"
                        aria-label={`${rowName} ${FLAG_LABEL.toLowerCase()}`}
                        value={test.flag ?? ''}
                        onChange={(event) => onChange(index, { flag: (event.target.value || null) as ReportTest['flag'] })}
                      >
                        {FLAG_OPTIONS.map(({ value, label }) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </fieldset>
  );
}
