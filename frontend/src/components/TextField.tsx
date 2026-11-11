import type { ComponentProps } from 'react';

interface TextFieldProps extends ComponentProps<'input'> {
  id: string;
  label: string;
  error?: string;
}

export const INPUT_CLASS =
  'min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 transition-colors placeholder:text-ink-muted/60 hover:border-ink-muted focus-visible:border-ink focus-visible:outline-none aria-invalid:border-status-danger-fg';

/**
 * Labelled text input with an inline error message.
 * @param props.id - Input id, which also links the label and error
 * @param props.label - Visible label
 * @param props.error - Validation message, if any
 * @returns The field
 */
export function TextField({ id, label, error, className = '', ...props }: TextFieldProps) {
  const errorId = `${id}-error`;

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-ink-muted">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={INPUT_CLASS}
        {...props}
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-status-danger-fg">
          {error}
        </p>
      )}
    </div>
  );
}
