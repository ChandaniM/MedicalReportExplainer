import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the authenticate hook from a verified token. */
    userId: string;
  }
}
