import { Disclaimer } from '@/components/Disclaimer';
import { ProgressSteps } from '@/components/ProgressSteps';
import { UploadForm } from '@/features/upload/UploadForm';

/**
 * Upload page, the start of the flow.
 * @returns The page
 */
export default function UploadPage() {
  return (
    <div className="space-y-5">
      <div>
        <ProgressSteps current="Upload" />
        <h1 className="text-3xl font-bold">Understand your lab report</h1>
        <p className="mt-2 text-lg text-ink-muted">
          Upload a report to see each value in plain language, with trusted sources and questions for your doctor.
        </p>
      </div>
      <UploadForm />
      <Disclaimer />
    </div>
  );
}
