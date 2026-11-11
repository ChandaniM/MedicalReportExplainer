/**
 * Top-level error message for failed requests.
 * @param props.message - The message to show
 * @returns The notice
 */
export function ErrorNotice({ message }: { message: string }) {
  return (
    <p role="alert" className="border-l-2 border-status-danger-fg pl-4 text-status-danger-fg">
      {message}
    </p>
  );
}
