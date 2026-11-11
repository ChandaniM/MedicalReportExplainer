import { Disclaimer } from '@/components/Disclaimer';
import { ProgressSteps } from '@/components/ProgressSteps';
import { UploadForm } from '@/features/upload/UploadForm';

/**
 * Upload page, the start of the flow.
 * @returns The page
 */
export default function UploadPage() {
  return (
    <div>
      <ProgressSteps current="Upload" />
      <h1 className="text-4xl sm:text-5xl">Understand your lab report</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-muted">
        Lab reports are hard to read. Share yours and we&apos;ll go through it value by value, in plain words, with
        trusted sources and a few questions you can take to your doctor.
      </p>
      <div className="mt-10">
        <UploadForm />
      </div>
      <div className="mt-14">
        <Disclaimer />
      </div>
    </div>
  );
}
