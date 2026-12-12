import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { config } from '../../config';
import { ACCEPT_ATTRIBUTE } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import { useUploadReport } from '../../hooks/useUploadReport';
import type { UploadedReport } from '../../types/report';
import { reportFileSchema } from './uploadSchema';

const INPUT_ID = 'report-file';
const HINT_ID = 'report-file-hint';
const ERROR_ID = 'report-file-error';

/**
 * A drop box for one lab report (click to choose or drag it in) and a Submit button
 * that sends the file to the backend.
 * @param props.onUploaded - Called with the stored report once the backend accepts the file
 * @returns The upload form
 */
export function UploadForm({ onUploaded }: { onUploaded: (report: UploadedReport) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const upload = useUploadReport();

  /**
   * Stores the chosen file and clears old messages.
   * @param next - The file picked or dropped, if any
   */
  const selectFile = (next: File | undefined) => {
    if (!next) return;
    setFile(next);
    setValidationError(null);
    upload.reset();
  };

  /** Handles a file picked with the file browser. */
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => selectFile(event.target.files?.[0]);

  /** Allows dropping and shows the drag highlight. */
  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  /** Handles a dropped file instead of letting the browser open it. */
  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    selectFile(event.dataTransfer.files[0]);
  };

  /** Validates the file and sends it to the backend. */
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = reportFileSchema.safeParse(file);
    if (!result.success) {
      setValidationError(result.error.issues[0]?.message ?? MESSAGES.ERROR_REQUIRED);
      return;
    }
    upload.mutate(result.data, { onSuccess: (report) => onUploaded(report) });
  };

  const errorMessage = validationError ?? upload.error?.message;

  return (
    <form className="upload" onSubmit={handleSubmit} noValidate>
      <input
        id={INPUT_ID}
        className="visually-hidden"
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        onChange={handleChange}
        disabled={upload.isPending}
        aria-describedby={[HINT_ID, errorMessage ? ERROR_ID : ''].filter(Boolean).join(' ')}
      />
      <label
        htmlFor={INPUT_ID}
        className={`dropzone${isDragging ? ' dropzone--active' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <svg className="dropzone__icon" aria-hidden="true" viewBox="0 0 24 24" width="28" height="28">
          <path
            d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7l-4-4Zm0 0v4h4M9.5 12.5h5M9.5 16h2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="dropzone__title">{file ? file.name : MESSAGES.DROP_TITLE}</span>
        <span id={HINT_ID} className="dropzone__hint">
          {MESSAGES.DROP_HINT(config.maxFileSizeMb)}
        </span>
      </label>

      {errorMessage && (
        <p id={ERROR_ID} className="message message--error" role="alert">
          {errorMessage}
        </p>
      )}

      <button type="submit" disabled={upload.isPending}>
        {upload.isPending ? MESSAGES.SUBMITTING : MESSAGES.SUBMIT}
      </button>
    </form>
  );
}
