import type { Readable } from 'node:stream';

/** Where original report files live. Files are private and only streamed to their owner. */
export interface FileStorage {
  /**
   * Stores a file.
   * @param key - Storage key, e.g. reports/<userId>/<reportId>.pdf
   * @param body - File bytes
   * @param contentType - MIME type detected from the bytes
   */
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /**
   * Opens a file for streaming.
   * @param key - Storage key
   * @returns A readable stream of the file bytes
   */
  get(key: string): Promise<Readable>;
  /**
   * Deletes files. Missing keys are ignored.
   * @param keys - Storage keys
   */
  remove(keys: string[]): Promise<void>;
}
