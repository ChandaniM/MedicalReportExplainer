'use client';

import { useState, type ChangeEvent, type DragEvent } from 'react';

import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_MB } from '@/constants/limits';

const INPUT_ID = 'report-file';
const ERROR_ID = `${INPUT_ID}-error`;

interface FileDropzoneProps {
  onSelect: (file: File) => void;
  error?: string;
  disabled?: boolean;
}

/**
 * File picker that also accepts drag and drop. On phones the native picker offers the
 * camera. It reports the chosen file and leaves validation to the form.
 * @param props.onSelect - Called with the chosen file
 * @param props.error - Validation message, if any
 * @param props.disabled - Blocks new selections while uploading
 * @returns The dropzone
 */
export function FileDropzone({ onSelect, error, disabled = false }: FileDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  /** Passes on a picked file, and clears the input so the same file can be re-picked. */
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onSelect(file);
    event.target.value = '';
  };

  /** Marks the zone as a drop target. */
  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  /** Passes on a dropped file. */
  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !disabled) onSelect(file);
  };

  return (
    <div>
      <input
        id={INPUT_ID}
        type="file"
        accept={ALLOWED_UPLOAD_TYPES.join(',')}
        disabled={disabled}
        onChange={handleChange}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? ERROR_ID : undefined}
        className="peer sr-only"
      />
      <label
        htmlFor={INPUT_ID}
        onDragOver={handleDragOver}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`block cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
          isDragging ? 'border-primary bg-primary-soft' : 'border-line-strong bg-surface hover:bg-primary-soft'
        }`}
      >
        <span className="block text-lg font-semibold">Choose your lab report</span>
        <span className="mt-1 block text-ink-muted">
          or drag it here. PDF, JPG, or PNG, up to {MAX_UPLOAD_MB} MB.
        </span>
      </label>
      {error && (
        <p id={ERROR_ID} role="alert" className="mt-2 text-sm text-status-danger-fg">
          {error}
        </p>
      )}
    </div>
  );
}
