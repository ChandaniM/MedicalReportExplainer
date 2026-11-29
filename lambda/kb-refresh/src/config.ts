import { z } from 'zod';

/** Lambda environment variables (set them in the Lambda console, Configuration > Environment variables). */
const envSchema = z.object({
  /** S3 bucket the collected pages are saved in, e.g. medical-report-explainer-278777648900 */
  KNOWLEDGE_BUCKET: z.string().min(1),
  /** Folder in the bucket. The backend's ingest worker reads the same folder. */
  KNOWLEDGE_PREFIX: z
    .string()
    .min(1)
    .default('knowledge/medlineplus/')
    .transform((value) => (value.endsWith('/') ? value : `${value}/`)),
  /** How many times one run may hand over to a fresh Lambda run when time runs low. */
  MAX_CONTINUATIONS: z.coerce.number().int().min(0).max(20).default(5),
});

export type LambdaConfig = ReturnType<typeof loadConfig>;

/**
 * Reads and checks the Lambda's settings.
 * @param env - Environment variables (process.env)
 * @returns The checked settings
 * @throws {Error} Naming every missing or invalid setting
 */
export function loadConfig(env: NodeJS.ProcessEnv) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = Object.entries(z.flattenError(parsed.error).fieldErrors).map(([name, errors]) => `${name}: ${errors?.join(', ')}`);
    throw new Error(`Invalid Lambda settings: ${problems.join('; ')}`);
  }
  const value = parsed.data;
  return {
    bucket: value.KNOWLEDGE_BUCKET,
    prefix: value.KNOWLEDGE_PREFIX,
    maxContinuations: value.MAX_CONTINUATIONS,
  };
}
