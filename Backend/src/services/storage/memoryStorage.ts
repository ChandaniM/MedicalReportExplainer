import { Readable } from 'node:stream';

import type { FileStorage } from './storage.js';

export interface MemoryStorage extends FileStorage {
  files: Map<string, { body: Buffer; contentType: string }>;
}

/**
 * In-memory storage for tests.
 * @returns The storage, with its `files` map exposed for assertions
 */
export function createMemoryStorage(): MemoryStorage {
  const files = new Map<string, { body: Buffer; contentType: string }>();
  return {
    files,
    /** Saves the bytes in the map. */
    async put(key, body, contentType) {
      files.set(key, { body, contentType });
    },
    /** Streams the bytes back. */
    async get(key) {
      const file = files.get(key);
      if (!file) throw new Error(`No such file: ${key}`);
      return Readable.from(file.body);
    },
    /** Drops the keys from the map. */
    async remove(keys) {
      for (const key of keys) files.delete(key);
    },
  };
}
