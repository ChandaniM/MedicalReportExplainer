import type { ComponentProps } from 'react';

interface TextFieldProps extends ComponentProps<'input'> {
  id: string;
  label: string;
  error?: string;
}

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
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className="min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 aria-invalid:border-status-danger-fg"
        {...props}
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-status-danger-fg">
          {error}
        </p>
      )}
    </div>
  );
}
