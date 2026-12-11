import { config } from './config/index.js';
import { createApp } from './app.js';

const server = createApp().listen(config.port, () => {
  console.log(JSON.stringify({ level: 'info', message: `API listening on port ${config.port}` }));
});

/**
 * Stops accepting new connections and exits once in-flight requests finish.
 * @param signal - The OS signal that triggered shutdown
 */
function shutdown(signal: string): void {
  console.log(JSON.stringify({ level: 'info', message: `${signal} received, shutting down` }));
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
