import type { FieldDefinition } from './reviewFields';

interface DetailsFieldsetProps<K extends string> {
  /** Card heading, e.g. "Patient". */
  legend: string;
  /** Fields to show, in order. */
  fields: FieldDefinition<K>[];
  /** Current value of each field (null shows as empty). */
  values: Record<K, string | null>;
  /** Called with the field key and its new text on every edit. */
  onChange: (key: K, value: string) => void;
}

/**
 * A card of labelled, editable text fields (used for patient and report details).
 * @returns The fieldset
 */
export function DetailsFieldset<K extends string>({ legend, fields, values, onChange }: DetailsFieldsetProps<K>) {
  return (
    <fieldset className="card">
      <legend className="card__title">{legend}</legend>
      <div className="fields">
        {fields.map(({ key, label }) => (
          <label key={key} className="field">
            <span className="field__label">{label}</span>
            <input className="input" value={values[key] ?? ''} onChange={(event) => onChange(key, event.target.value)} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
