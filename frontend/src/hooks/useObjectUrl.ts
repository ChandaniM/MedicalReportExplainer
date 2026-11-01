import { useEffect, useState } from 'react';

/**
 * Creates a temporary browser URL for a file and revokes it on cleanup. The URL is
 * created in an effect because Next.js hides pages rather than unmounting them, and
 * hiding runs this cleanup; the effect then recreates the URL when the page returns.
 * @param file - The file to preview, or null
 * @returns The object URL, or null until it is ready
 */
export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is an external resource tied to this effect's lifetime
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [file]);

  return url;
}
