/**
 * Saves collected MedlinePlus pages in S3 as JSON, one file per test:
 * <prefix><testId>.json (the same format as the backend's knowledge/medlineplus/ files).
 * Each file carries its content hash as S3 metadata, so unchanged pages are not written again.
 */
import { HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import type { LabTestDocument } from '../../../Backend/src/services/rag/medlineplusParser.js';

/** S3 metadata key that holds the page's content hash (S3 stores it as x-amz-meta-dochash). */
export const DOC_HASH_METADATA = 'dochash';

/** HTTP statuses S3 returns for a file that does not exist (403 when the role cannot list the bucket). */
const MISSING_STATUSES = new Set([403, 404]);

/** Where the pages are saved. */
export interface PageStore {
  /** The content hash of the saved page, or null when it is not saved yet. */
  getDocHash: (testId: string) => Promise<string | null>;
  /** Saves (or replaces) a page with its content hash. */
  putDocument: (doc: LabTestDocument, docHash: string) => Promise<void>;
}

/**
 * Builds the S3 key for a page.
 * @param prefix - Folder in the bucket, ending in "/"
 * @param testId - MedlinePlus page id, e.g. "hemoglobin-test"
 * @returns The key, e.g. "knowledge/medlineplus/hemoglobin-test.json"
 */
export function pageKey(prefix: string, testId: string): string {
  return `${prefix}${testId}.json`;
}

/**
 * Creates a page store on an S3 bucket.
 * @param s3 - S3 client
 * @param bucket - Bucket name
 * @param prefix - Folder in the bucket, ending in "/"
 * @returns The store
 */
export function createS3PageStore(s3: S3Client, bucket: string, prefix: string): PageStore {
  return {
    async getDocHash(testId) {
      try {
        const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: pageKey(prefix, testId) }));
        return head.Metadata?.[DOC_HASH_METADATA] ?? null;
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status !== undefined && MISSING_STATUSES.has(status)) return null;
        throw err;
      }
    },
    async putDocument(doc, docHash) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: pageKey(prefix, doc.testId),
          Body: JSON.stringify(doc),
          ContentType: 'application/json',
          Metadata: { [DOC_HASH_METADATA]: docHash },
        }),
      );
    },
  };
}
