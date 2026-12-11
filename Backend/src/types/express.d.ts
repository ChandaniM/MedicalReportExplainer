import type { PublicUser } from './user.js';

declare global {
  namespace Express {
    interface Request {
      /** Unique id for tracing this request through logs. */
      id: string;
      /** The logged-in user, set by the requireAuth middleware. */
      user?: PublicUser;
    }
  }
}

export {};
