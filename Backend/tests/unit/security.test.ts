import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { createTokenSigner, hashPassword, verifyPassword } from '../../src/services/security.js';

const SECRET = 'x'.repeat(32);

describe('token signer', () => {
  const tokens = createTokenSigner(SECRET, '7d');

  it('round-trips the user id', () => {
    expect(tokens.verify(tokens.sign('user-1'))).toBe('user-1');
  });

  it('rejects garbage, other secrets, expired tokens and other algorithms', () => {
    expect(tokens.verify('not-a-token')).toBeNull();
    expect(tokens.verify(createTokenSigner('y'.repeat(32), '7d').sign('user-1'))).toBeNull();
    expect(tokens.verify(jwt.sign({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) - 10 }, SECRET))).toBeNull();
    expect(tokens.verify(jwt.sign({ sub: 'user-1' }, SECRET, { algorithm: 'HS512' }))).toBeNull();
  });
});

describe('password hashing', () => {
  it('verifies the right password only', async () => {
    const hash = await hashPassword('correct-horse');
    expect(hash).not.toContain('correct-horse');
    expect(await verifyPassword('correct-horse', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });
});
