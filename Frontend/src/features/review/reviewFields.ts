import type { ReportData, ReportTest } from '../../types/report';

/** One editable text field: which key it edits and its label. */
export interface FieldDefinition<K extends string> {
  key: K;
  label: string;
}

/** Patient fields, in display order. */
export const PATIENT_FIELDS: FieldDefinition<keyof ReportData['patient']>[] = [
  { key: 'name', label: 'Name' },
  { key: 'age', label: 'Age' },
  { key: 'sex', label: 'Sex' },
  { key: 'patientId', label: 'Patient ID' },
];

/** Report fields, in display order. */
export const REPORT_FIELDS: FieldDefinition<keyof ReportData['report']>[] = [
  { key: 'lab', label: 'Lab' },
  { key: 'reportType', label: 'Report type' },
  { key: 'doctor', label: 'Doctor' },
  { key: 'collectedOn', label: 'Collected on' },
  { key: 'reportedOn', label: 'Reported on' },
];

/** Test text columns, in display order (the flag column is a select, added separately). */
export const TEST_TEXT_COLUMNS: FieldDefinition<'name' | 'value' | 'unit' | 'range'>[] = [
  { key: 'name', label: 'Test' },
  { key: 'value', label: 'Result' },
  { key: 'unit', label: 'Unit' },
  { key: 'range', label: 'Normal range' },
];

/** Label of the flag column. */
export const FLAG_LABEL = 'Flag';

/** Flag choices; an empty value means the report does not mark the result. */
export const FLAG_OPTIONS: { value: NonNullable<ReportTest['flag']> | ''; label: string }[] = [
  { value: '', label: '—' },
  { value: 'HIGH', label: 'High' },
  { value: 'LOW', label: 'Low' },
  { value: 'ABNORMAL', label: 'Abnormal' },
];

/**
 * Turns an edited input value back into the JSON shape, where "empty" is null.
 * @param value - Text typed in the input
 * @returns The text, or null when it is empty
 */
export const toNullable = (value: string): string | null => (value === '' ? null : value);
