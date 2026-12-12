import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config/index.js';
import { API_PATHS, JSON_BODY_LIMIT } from './constants/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';
import { authRouter } from './routes/auth.routes.js';
import { reportRouter } from './routes/report.routes.js';

/**
 * Builds the Express app with security middleware, routes, and central error handling.
 * Kept separate from `server.ts` so tests can use it without opening a port.
 * @returns The configured Express application
 */
export function createApp(): Express {
  const app = express();
  // Behind a proxy (nginx in Docker) the client IP comes from X-Forwarded-For.
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);

  app.use(requestId);
  app.use(helmet());
  // credentials: the browser sends the login cookie with API calls from the allowed origins.
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(rateLimit({ windowMs: config.rateLimitWindowMs, limit: config.rateLimitMax }));

  app.get(API_PATHS.HEALTH, (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } });
  });
  app.use(`${API_PATHS.PREFIX}${API_PATHS.AUTH}`, authRouter);
  app.use(`${API_PATHS.PREFIX}${API_PATHS.REPORTS}`, reportRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
