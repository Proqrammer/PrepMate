import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { getLocalAiStatus, localAiMode, notReadyMessage } from './status.js';

/** R3-C: one log line at startup about the optional local AI (never blocks the start). */
export function logLocalAiMode() {
  const mode = localAiMode();
  if (mode === 'local') return;
  getLocalAiStatus({ force: true })
    .then((status) => {
      if (status.ready) logger.info(`Local AI (${mode}): Ollama ${status.version ?? ''} ready at ${status.url}, model ${env.OLLAMA_MODEL_SMART}`);
      else logger.warn(`Local AI (${mode}): ${notReadyMessage(status)} PrepMate works without it.`);
      if (!status.local) logger.warn('OLLAMA_URL is not on this computer: notes will be sent to that machine.');
    })
    .catch(() => {});
}
