import { Readable } from 'node:stream';

import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import type { Config } from '../../config/index.js';
import type { FileStorage } from './storage.js';

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const MAX_KEYS_PER_DELETE = 1000;

/**
 * Builds S3-compatible storage (AWS S3 in ap-south-1, or LocalStack locally). Objects are
 * written with server-side encryption.
 * @param config - App config with the S3_* settings
 * @returns The storage implementation
 */
export function createS3Storage(config: Config): FileStorage {
  const client = new S3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
    maxAttempts: MAX_ATTEMPTS,
    requestHandler: { requestTimeout: REQUEST_TIMEOUT_MS },
  });
  const bucket = config.S3_BUCKET;
  // Local S3 stand-ins may not support SSE headers; real S3 gets AES256 encryption at rest.
  const encryption = config.S3_ENDPOINT ? {} : { ServerSideEncryption: 'AES256' as const };

  return {
    /** Uploads one object. */
    async put(key, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ...encryption }));
    },

    /** Streams one object. */
    async get(key) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (!(result.Body instanceof Readable)) throw new Error('Unexpected S3 body type');
      return result.Body;
    },

    /** Deletes objects in batches of 1000, the S3 limit. */
    async remove(keys) {
      for (let start = 0; start < keys.length; start += MAX_KEYS_PER_DELETE) {
        const batch = keys.slice(start, start + MAX_KEYS_PER_DELETE).map((Key) => ({ Key }));
        await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch, Quiet: true } }));
      }
    },
  };
}
