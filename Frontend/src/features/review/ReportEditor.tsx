import { useState, type FormEvent } from 'react';
import { StatusMessage } from '../../components/StatusMessage';
import { MESSAGES } from '../../constants/messages';
import { useSaveReport } from '../../hooks/useSaveReport';
import { useStartExplanation } from '../../hooks/useStartExplanation';
import type { ReportData, ReportTest } from '../../types/report';
import { DetailsFieldset } from './DetailsFieldset';
import { TestsTable } from './TestsTable';
import { reportDataSchema } from './reportDataSchema';
import { PATIENT_FIELDS, REPORT_FIELDS, toNullable } from './reviewFields';

const NOTES_ID = 'report-notes';
const NEWLINE = '\n';

interface ReportEditorProps {
  /** Report id, used when saving. */
  reportId: string;
  /** The extracted JSON to start from. */
  initialData: ReportData;
  /** Called once the explanation has been started, to move to the explanation page. */
  onExplained: () => void;
}

/**
 * Editable form of the data extracted from a report, with Save and "Explain my report" buttons.
 * Explaining saves the current edits first, so the explanation always matches what is shown.
 * @returns Patient, report, tests, and notes cards and the action bar
 */
export function ReportEditor({ reportId, initialData, onExplained }: ReportEditorProps) {
  const [data, setEditedData] = useState(initialData);
  const [validationError, setValidationError] = useState<string | null>(null);
  const save = useSaveReport(reportId);
  const explain = useStartExplanation(reportId);
  /** True from clicking "Explain my report" until it moves on or fails. */
  const [isExplaining, setIsExplaining] = useState(false);
  const isBusy = save.isPending || isExplaining;

  /** Applies an edit and clears the last save message, since there are unsaved changes again. */
  const setData = (update: (prev: ReportData) => ReportData) => {
    setEditedData(update);
    setValidationError(null);
    if (!save.isPending) save.reset();
    if (!explain.isPending) explain.reset();
  };

  /**
   * Validates the edits and shows the first problem.
   * @returns The data ready to save, or null when it is not valid
   */
  const validate = (): ReportData | null => {
    const result = reportDataSchema.safeParse(data);
    if (!result.success) {
      setValidationError(result.error.issues[0]?.message ?? MESSAGES.ERROR_GENERIC);
      return null;
    }
    return { ...data, notes: data.notes.filter((note) => note.trim()) };
  };

  /** Saves the edits. */
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const valid = validate();
    if (valid) save.mutate(valid);
  };

  /** Saves the edits, starts the explanation, then moves to the explanation page. */
  const handleExplain = async () => {
    const valid = validate();
    if (!valid) return;
    setIsExplaining(true);
    try {
      await save.mutateAsync(valid);
      await explain.mutateAsync();
      onExplained();
    } catch {
      // The failed mutation keeps its error, which is shown below.
      setIsExplaining(false);
    }
  };

  const errorMessage = validationError ?? save.error?.message ?? explain.error?.message;

  /** Updates one patient field. */
  const setPatient = (key: keyof ReportData['patient'], value: string) =>
    setData((prev) => ({ ...prev, patient: { ...prev.patient, [key]: toNullable(value) } }));

  /** Updates one report field. */
  const setReport = (key: keyof ReportData['report'], value: string) =>
    setData((prev) => ({ ...prev, report: { ...prev.report, [key]: toNullable(value) } }));

  /** Updates fields of one test row. Name and value stay strings; the rest become null when empty. */
  const setTest = (index: number, changes: Partial<ReportTest>) =>
    setData((prev) => ({
      ...prev,
      tests: prev.tests.map((test, i) => {
        if (i !== index) return test;
        const next = { ...test, ...changes };
        return { ...next, unit: toNullable(next.unit ?? ''), range: toNullable(next.range ?? '') };
      }),
    }));

  /** Updates the notes; one note per line. Blank lines are dropped when saving. */
  const setNotes = (text: string) => setData((prev) => ({ ...prev, notes: text === '' ? [] : text.split(NEWLINE) }));

  return (
    <form className="review__cards" onSubmit={handleSubmit} noValidate>
      <DetailsFieldset legend={MESSAGES.PATIENT_TITLE} fields={PATIENT_FIELDS} values={data.patient} onChange={setPatient} />
      <DetailsFieldset legend={MESSAGES.REPORT_TITLE} fields={REPORT_FIELDS} values={data.report} onChange={setReport} />
      <TestsTable tests={data.tests} onChange={setTest} />
      <fieldset className="card">
        <legend className="card__title">{MESSAGES.NOTES_TITLE}</legend>
        <label htmlFor={NOTES_ID} className="visually-hidden">{MESSAGES.NOTES_TITLE}</label>
        <textarea
          id={NOTES_ID}
          className="input input--textarea"
          value={data.notes.join(NEWLINE)}
          placeholder={MESSAGES.NOTES_PLACEHOLDER}
          onChange={(event) => setNotes(event.target.value)}
        />
      </fieldset>

      <div className="review__actions">
        {errorMessage && <StatusMessage error text={errorMessage} />}
        {save.isSuccess && !isExplaining && <StatusMessage text={MESSAGES.SAVED} />}
        <button type="submit" className="button-secondary review__action" disabled={isBusy}>
          {save.isPending && !isExplaining ? MESSAGES.SAVING : MESSAGES.SAVE}
        </button>
        <button type="button" className="review__action" disabled={isBusy} onClick={handleExplain}>
          {isExplaining ? MESSAGES.EXPLAINING : MESSAGES.EXPLAIN}
        </button>
      </div>
    </form>
  );
}
