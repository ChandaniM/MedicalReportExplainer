import type { ComponentProps } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger';

export const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-strong',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-canvas',
  danger: 'border border-status-danger-fg bg-surface text-status-danger-fg hover:bg-status-danger-bg',
};

export const BUTTON_BASE_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';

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
