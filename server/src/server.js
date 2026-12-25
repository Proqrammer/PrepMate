import { app } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { assertEnv, env } from './config/env.js';
import { initQueue, stopQueue } from './jobs/queue.js';
import { cleanupStaleUploads } from './middlewares/upload.js';
import { recoverInterruptedOcr, stopOcr } from './services/ocr.service.js';
import { cleanupIncomingPages } from './services/pageImages.service.js';
import { startBackups, stopBackups } from './services/backup.service.js';
import { startReminders, stopReminders } from './services/push/reminders.js';
import { cleanupMp3 } from './services/speech/mp3.service.js';
import { syncAdminRoles } from './services/access.service.js';
import { migrateEmailVerification } from './services/authEmail.service.js';
import { flushMail, logMailMode } from './services/mail/index.js';
import { recoverInterruptedEnhancements, stopEnhancementQueue } from './services/localAi/enhancement.service.js'; // R3-C
import { logLocalAiMode } from './services/localAi/startup.js'; // R3-C
import { logger } from './utils/logger.js';

const SHUTDOWN_TIMEOUT_MS = 40_000;

const start = async () => {
  assertEnv();
  if (env.ANSWER_AI_MISSING_KEY) logger.warn(`The online AI is off: ${env.ANSWER_AI_MISSING_KEY} is not set`);
  await connectDB();
  await cleanupStaleUploads();
  await cleanupIncomingPages();
  await cleanupMp3();
  await recoverInterruptedOcr();
  await syncAdminRoles(); // W3 (#14): ADMIN_EMAILS → admin role, disabled-account cache
  // R3-B: accounts from before email verification count as verified; say where emails go.
  const migrated = await migrateEmailVerification();
  if (migrated) logger.info(`Email verification: ${migrated} existing account(s) marked as verified`);
  logMailMode();
  await initQueue();
  await recoverInterruptedEnhancements(); // R3-C: local-AI runs cut off by a restart → resumable
  logLocalAiMode(); // R3-C
  startBackups();
  startReminders();

  const server = app.listen(env.PORT, () => {
    logger.info(`PrepMate API listening on port ${env.PORT} (${env.NODE_ENV}, AI provider: ${env.AI_PROVIDER})`);
  });
  server.on('error', (err) => {
    logger.error('HTTP server error', err);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down gracefully`);
    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await new Promise((resolve) => server.close(resolve));
      await stopQueue();
      await stopOcr();
      await stopEnhancementQueue(); // R3-C
      await flushMail(); // R3-B: queued emails
      await stopBackups();
      await stopReminders();
      await disconnectDB();
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', reason instanceof Error ? reason : { reason: String(reason) });
});

start().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
