import type { FastifyBaseLogger } from 'fastify';
import type pg from 'pg';

import type { Config } from '../config/index.js';
import type { TokenSigner } from './security.js';
import type { FileStorage } from './storage/storage.js';

/** Everything services need, passed in so tests can swap storage and config. */
export interface ServiceDeps {
  config: Config;
  db: pg.Pool;
  storage: FileStorage;
  tokens: TokenSigner;
  log: FastifyBaseLogger;
}
