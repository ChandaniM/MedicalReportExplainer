import { HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import type { LabTestDocument } from '../../../Backend/src/services/rag/medlineplusParser.js';
import { createS3PageStore, pageKey } from '../src/s3store.js';

/**
 * A fake S3 client whose send() returns or throws what the test says.
 * @param send - Fake send
 */
const fakeS3 = (send: (command: unknown) => Promise<unknown>) => ({ send: vi.fn(send) }) as unknown as S3Client & { send: ReturnType<typeof vi.fn> };

/** An S3 error with an HTTP status, shaped like the AWS SDK's. */
const s3Error = (status: number) => Object.assign(new Error(`S3 ${status}`), { $metadata: { httpStatusCode: status } });

describe('S3 page store', () => {
  it('names each page <prefix><testId>.json', () => {
    expect(pageKey('knowledge/medlineplus/', 'hemoglobin-test')).toBe('knowledge/medlineplus/hemoglobin-test.json');
  });

  it('reads the saved content hash from the file metadata', async () => {
    const s3 = fakeS3(async () => ({ Metadata: { dochash: 'abc' } }));
    expect(await createS3PageStore(s3, 'b', 'p/').getDocHash('cbc')).toBe('abc');
    const command = s3.send.mock.calls[0]![0] as HeadObjectCommand;
    expect(command.input).toEqual({ Bucket: 'b', Key: 'p/cbc.json' });
  });

  it('treats a missing file (404 or 403) as not saved yet', async () => {
    expect(await createS3PageStore(fakeS3(async () => Promise.reject(s3Error(404))), 'b', 'p/').getDocHash('cbc')).toBeNull();
    expect(await createS3PageStore(fakeS3(async () => Promise.reject(s3Error(403))), 'b', 'p/').getDocHash('cbc')).toBeNull();
  });

  it('passes other S3 errors on', async () => {
    await expect(createS3PageStore(fakeS3(async () => Promise.reject(s3Error(500))), 'b', 'p/').getDocHash('cbc')).rejects.toThrow('S3 500');
  });

  it('saves the page as JSON with its hash in the metadata', async () => {
    const s3 = fakeS3(async () => ({}));
    const doc = { testId: 'cbc', title: 'CBC', sections: [] } as unknown as LabTestDocument;
    await createS3PageStore(s3, 'b', 'p/').putDocument(doc, 'h1');
    const command = s3.send.mock.calls[0]![0] as PutObjectCommand;
    expect(command.input).toMatchObject({ Bucket: 'b', Key: 'p/cbc.json', ContentType: 'application/json', Metadata: { dochash: 'h1' } });
    expect(JSON.parse(String(command.input.Body))).toEqual(doc);
  });
});
