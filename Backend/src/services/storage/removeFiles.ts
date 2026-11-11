import { ERROR_CODE, HTTP_STATUS } from '../../constants/index.js';
import { AppError } from '../../utils/AppError.js';
import type { ServiceDeps } from '../deps.js';

/**
 * Deletes files, turning storage failures into a safe 502 for the client.
 * @param deps - Service dependencies
 * @param keys - Storage keys to delete
 * @throws {AppError} 502 STORAGE_ERROR when storage fails
 */
export async function removeFiles(deps: Pick<ServiceDeps, 'storage' | 'log'>, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    await deps.storage.remove(keys);
  } catch (error) {
    deps.log.error({ err: error, count: keys.length }, 'File deletion failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODE.STORAGE_ERROR, 'We could not delete your files. Please try again.');
  }
}
