import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import type { ObjectStore } from './objectStore.js';

/** HTTP status S3 answers for a missing object. */
const NOT_FOUND_STATUS = 404;

/** Settings for the S3 bucket (LocalStack or real AWS). */
export interface S3StoreOptions {
  bucket: string;
  region: string;
  /** LocalStack endpoint, e.g. http://localhost:4566; undefined for real AWS. */
  endpoint?: string;
  forcePathStyle: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
}

/**
 * Tells whether an S3 error means "no such object".
 * @param err - Error thrown by the S3 client
 */
function isNotFound(err: unknown): boolean {
  return err instanceof S3ServiceException && (err.$metadata.httpStatusCode === NOT_FOUND_STATUS || err.name === 'NoSuchKey' || err.name === 'NotFound');
}

/**
 * Creates an object store backed by one S3 bucket. The bucket must already exist
 * (LocalStack creates it on start; see docker/localstack/init-s3.sh).
 * @param options - Bucket and connection settings
 * @returns The store
 */
export function createS3Store(options: S3StoreOptions): ObjectStore {
  const client = new S3Client({
    region: options.region,
    endpoint: options.endpoint,
    forcePathStyle: options.forcePathStyle,
    credentials:
      options.accessKeyId && options.secretAccessKey ? { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey } : undefined,
  });
  const { bucket } = options;

  return {
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
      return `s3://${bucket}/${key}`;
    },
    async get(key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },
    async exists(key) {
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (err) {
        if (isNotFound(err)) return false;
        throw err;
      }
    },
  };
}
