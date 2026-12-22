import { env } from '../config/env.js';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const activeLevel = env.isTest ? LEVELS.warn : env.isProduction ? LEVELS.info : LEVELS.debug;

const write = (level, message, meta) => {
  if (LEVELS[level] > activeLevel) return;
  const entry = { time: new Date().toISOString(), level, message };
  if (meta !== undefined) {
    entry.meta = meta instanceof Error ? { name: meta.name, message: meta.message, stack: meta.stack } : meta;
  }
  const line = env.isProduction ? JSON.stringify(entry) : `[${entry.time}] ${level.toUpperCase()} ${message}${meta !== undefined ? ` ${JSON.stringify(entry.meta)}` : ''}`;
  (level === 'error' || level === 'warn' ? console.error : console.log)(line);
};

export const logger = {
  error: (message, meta) => write('error', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  info: (message, meta) => write('info', message, meta),
  debug: (message, meta) => write('debug', message, meta),
};
