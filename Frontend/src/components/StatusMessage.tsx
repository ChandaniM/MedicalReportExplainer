/**
 * One status or error line.
 * @param props.text - Text to show
 * @param props.error - Shows it as an error (announced right away) instead of a status
 * @returns The line
 */
export function StatusMessage({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <p className={`message${error ? ' message--error' : ''}`} role={error ? 'alert' : 'status'}>
      {text}
    </p>
  );
}
