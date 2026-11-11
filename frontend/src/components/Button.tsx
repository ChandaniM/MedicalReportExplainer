import type { ComponentProps } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

export const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary px-6 text-white hover:bg-primary-strong',
  secondary: 'border border-line-strong px-5 text-ink hover:border-ink',
  quiet: 'px-1 text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink',
  danger: 'px-1 text-status-danger-fg underline decoration-status-danger-fg/30 underline-offset-4 hover:decoration-status-danger-fg',
};

export const BUTTON_BASE_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
}

/**
 * Standard button.
 * @param props.variant - Visual style; defaults to primary
 * @returns The button element
 */
export function Button({ variant = 'primary', type = 'button', className = '', ...props }: ButtonProps) {
  return <button type={type} className={`${BUTTON_BASE_CLASS} ${BUTTON_VARIANT_CLASSES[variant]} ${className}`} {...props} />;
}
