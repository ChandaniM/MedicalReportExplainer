'use client';

import { PDF_MIME_TYPE } from '@/constants/limits';
import { useObjectUrl } from '@/hooks/useObjectUrl';

const PREVIEW_CLASS = 'max-h-[28rem] w-full rounded-2xl border border-line bg-surface object-contain';

/**
 * Previews an uploaded PDF or image.
 * @param props.file - The file to show
 * @returns The preview, or nothing until the file URL is ready
 */
export function FilePreview({ file }: { file: File }) {
  const url = useObjectUrl(file);
  if (!url) return null;

  if (file.type === PDF_MIME_TYPE) {
    return (
      <object data={url} type={PDF_MIME_TYPE} aria-label={`Preview of ${file.name}`} className={`h-[28rem] ${PREVIEW_CLASS}`}>
        <p className="p-4 text-ink-muted">This browser can&apos;t preview PDFs here. {file.name} is still attached.</p>
      </object>
    );
  }

  // next/image cannot optimize a local blob URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={`Preview of ${file.name}`} className={PREVIEW_CLASS} />;
}
