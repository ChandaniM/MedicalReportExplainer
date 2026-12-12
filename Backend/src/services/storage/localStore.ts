import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ObjectStore } from './objectStore.js';

/**
 * Creates an object store backed by a local folder (keys become file paths inside it).
 * Used by the tests and when STORAGE_DRIVER=local.
 * @param root - Folder to keep the objects in
 * @returns The store
 */
export function createLocalStore(root: string): ObjectStore {
  const filePath = (key: string) => path.join(root, key);

  return {
    async put(key, body) {
      const target = filePath(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
      return target;
    },
    async create(key, body) {
      const target = filePath(key);
      await mkdir(path.dirname(target), { recursive: true });
      try {
        // "wx" fails when the file already exists.
        await writeFile(target, body, { flag: 'wx' });
        return true;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false;
        throw err;
      }
    },
    async get(key) {
      try {
        return await readFile(filePath(key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    async exists(key) {
      try {
        await access(filePath(key));
        return true;
      } catch {
        return false;
      }
    },
  };
}
