import app from './app';
import { attachMeetings, meshEnabled } from './domains/announcements/mesh';
import { env } from './config/env';
import { logger } from './utils/logger';

const port = env.PORT;

const server = app.listen(port, '0.0.0.0', () => {
  logger.info(`Server running in ${env.NODE_ENV} mode on port ${port} (0.0.0.0)`);
  logger.info(`API available at /api/${env.API_VERSION}`);
});

if (meshEnabled()) attachMeetings(server);

// Handle unhandled promise rejections
process.on('unhandledRejection', (err: Error) => {
  logger.error('UNHANDLED REJECTION! 💥 Shutting down...');
  logger.error(err.name, err.message);
  server.close(() => {
    process.exit(1);
  });
});

// Server initialized on port 3000

// Handle uncaught exceptions
process.on('uncaughtException', (err: Error) => {
  console.error('UNCAUGHT EXCEPTION! 💥 Shutting down...');
  console.error(err);
  logger.error('UNCAUGHT EXCEPTION! 💥 Shutting down...');
  logger.error(err.stack || err.message);
  process.exit(1);
});
