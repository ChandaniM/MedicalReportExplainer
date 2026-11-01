/**
 * Top-level error message for failed requests.
 * @param props.message - The message to show
 * @returns The notice
 */
export function ErrorNotice({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg bg-status-danger-bg px-4 py-3 text-status-danger-fg">
      {message}
    </p>
  );
}
