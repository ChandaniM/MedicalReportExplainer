import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

import { BCRYPT_COST } from '../constants/index.js';

const JWT_ALGORITHM = 'HS256';

/**
 * Hashes a password with bcrypt (runs on libuv's thread pool, so it doesn't block).
 * @param password - Plain password
 * @returns The hash
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

/**
 * Checks a password against a stored hash.
 * @param password - Plain password
 * @param hash - Stored bcrypt hash
 * @returns True when they match
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export interface TokenSigner {
  sign(userId: string): string;
  verify(token: string): string | null;
}

/**
 * Builds the JWT signer used for login tokens.
 * @param secret - JWT_SECRET from config
 * @param expiresIn - Lifetime such as "7d"
 * @returns sign(userId) and verify(token) -> userId or null
 */
export function createTokenSigner(secret: string, expiresIn: string): TokenSigner {
  return {
    /** Signs a token whose subject is the user id. */
    sign(userId) {
      return jwt.sign({}, secret, { algorithm: JWT_ALGORITHM, subject: userId, expiresIn: expiresIn as jwt.SignOptions['expiresIn'] });
    },
    /** Returns the user id from a valid token, or null for a missing, bad or expired one. */
    verify(token) {
      try {
        const payload = jwt.verify(token, secret, { algorithms: [JWT_ALGORITHM] });
        return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
      } catch {
        return null;
      }
    },
  };
}
