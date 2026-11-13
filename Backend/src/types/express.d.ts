declare global {
  namespace Express {
    interface Request {
      /** Unique id for tracing this request through logs. */
      id: string;
    }
  }
}

export {};
