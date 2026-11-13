import { z } from 'zod';
import { config } from '../../config';
import { ACCEPTED_FILE_TYPES } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';

const ACCEPTED_EXTENSIONS: readonly string[] = Object.values(ACCEPTED_FILE_TYPES).flat();

/**
 * Checks the file is a PDF, JPG, or PNG by type, or by extension when the system reports no type.
 * The backend must check the real file contents again.
 * @param file - File to check
 * @returns True when the type is accepted
 */
function isAcceptedType(file: File): boolean {
  if (file.type) return file.type in ACCEPTED_FILE_TYPES;
  const name = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/** Validation for the chosen report file. */
export const reportFileSchema = z
  .instanceof(File, { message: MESSAGES.ERROR_REQUIRED })
  .refine(isAcceptedType, MESSAGES.ERROR_WRONG_TYPE)
  .refine((file) => file.size <= config.maxFileSizeBytes, MESSAGES.ERROR_TOO_LARGE(config.maxFileSizeMb));
