import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toBool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

// The server folder (…/server); relative CLIENT_DIST_DIR values are resolved from here.
const serverDir = fileURLToPath(new URL('../../', import.meta.url));

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';
const usesDevDefaults = nodeEnv === 'development' || isTest;

// The free local engine (no AI service, no API key, no costs) is the default. A paid AI provider is
// used only when AI_PROVIDER names it explicitly — having a key in the environment is not enough.
export const AI_PROVIDERS = Object.freeze(['local', 'anthropic', 'openai', 'gemini', 'mock', 'ollama']);
// R3-C: AI_MODE=hybrid adds optional free local AI (Ollama on this computer) on top of the local engine.
export const AI_MODES = Object.freeze(['local', 'hybrid']);
// Online AI for the chat and the grading of open answers only; the pack stays with AI_PROVIDER.
export const ANSWER_AI_PROVIDERS = Object.freeze(['gemini', 'openai', 'anthropic']);
const ANSWER_AI_MODELS = { gemini: 'gemini-3.5-flash', openai: 'gpt-5.4-nano', anthropic: 'claude-haiku-5-5' };
const answerAiWanted = (process.env.ANSWER_AI || '').trim().toLowerCase();
const answerAiKey = { gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' }[answerAiWanted];
// It is an extra: without its key the server starts and works as if it was not chosen.
const answerAi = answerAiKey && !process.env[answerAiKey]?.trim() ? '' : answerAiWanted;
const answerAiPlan = (process.env.ANSWER_AI_PLAN || '').trim().toLowerCase();
const resolveProvider = () => (process.env.AI_PROVIDER || '').trim().toLowerCase() || 'local';

// Addresses that only this computer or the home network can open. Everything else counts as public.
const LOCAL_HOST_RE = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\]|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/i;
const publicAddresses = (list) =>
  list.filter((address) => {
    try {
      return !LOCAL_HOST_RE.test(new URL(address).hostname);
    } catch {
      return false;
    }
  });

export const env = Object.freeze({
  NODE_ENV: nodeEnv,
  isProduction,
  isTest,
  PORT: toInt(process.env.PORT, 5000),
  // Postgres (Supabase) instead of MongoDB: postgresql://user@host:port/database. The password may stand in the address
  // or, as it is, in DATABASE_PASSWORD. Without DATABASE_URL the app uses MONGODB_URI. See src/db/postgres.js.
  DATABASE_URL: (process.env.DATABASE_URL || '').trim(),
  DATABASE_PASSWORD: (process.env.DATABASE_PASSWORD || '').trim(),
  DATABASE_SCHEMA: (process.env.DATABASE_SCHEMA || '').trim() || 'prepmate',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/prepmate',
  // Optional: another database on the same server than the one in MONGODB_URI. `npm run dev` sets it
  // (server/dev.env), so developing never writes into the real study data. Ignored in tests: they drop
  // their database, which must only ever be the one of MONGODB_URI_TEST.
  MONGODB_DB_NAME: isTest ? '' : (process.env.MONGODB_DB_NAME || '').trim(),
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  // Same-origin deployment: Express also serves the built client (no cross-site cookies needed).
  SERVE_CLIENT: toBool(process.env.SERVE_CLIENT, false),
  CLIENT_DIST_DIR: path.resolve(serverDir, process.env.CLIENT_DIST_DIR || '../client/dist'),

  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || (usesDevDefaults ? 'dev-access-secret-change-me' : ''),
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || (usesDevDefaults ? 'dev-refresh-secret-change-me' : ''),
  JWT_ACCESS_TTL: process.env.JWT_ACCESS_TTL || '15m',
  JWT_REFRESH_TTL_DAYS: toInt(process.env.JWT_REFRESH_TTL_DAYS, 7),
  BCRYPT_ROUNDS: toInt(process.env.BCRYPT_ROUNDS, isTest ? 4 : 12),

  UPLOAD_DIR: path.resolve(serverDir, process.env.UPLOAD_DIR || 'uploads/tmp'),
  // Key pair of the notifications (services/push), made on first use. New keys end every browser's subscription.
  PUSH_KEYS_FILE: path.resolve(serverDir, process.env.PUSH_KEYS_FILE || (isTest ? path.join(os.tmpdir(), 'prepmate-test-push-keys.json') : 'uploads/push-keys.json')),
  // Models of the natural read-aloud voices (`npm run voices`). Inside uploads/, which updates keep.
  VOICES_DIR: path.resolve(serverDir, process.env.VOICES_DIR || 'uploads/voices'),
  // Pictures of slides and pages shown next to the notes. Inside uploads/, which updates keep.
  PAGES_DIR: path.resolve(serverDir, process.env.PAGES_DIR || (isTest ? path.join(os.tmpdir(), 'prepmate-test-pages') : 'uploads/pages')),
  // Daily backups, outside the app's own folder (an update replaces that one).
  BACKUP_DIR: path.resolve(serverDir, process.env.BACKUP_DIR || '../../PrepMate-backups'),
  BACKUP_ENABLED: toBool(process.env.BACKUP_ENABLED, !isTest),
  MAX_FILE_SIZE_MB: toInt(process.env.MAX_FILE_SIZE_MB, 25),
  MAX_AUDIO_SIZE_MB: toInt(process.env.MAX_AUDIO_SIZE_MB, 300), // lecture recordings
  MAX_FILES_PER_UPLOAD: toInt(process.env.MAX_FILES_PER_UPLOAD, 10),
  MAX_MATERIAL_CHARS: toInt(process.env.MAX_MATERIAL_CHARS, 1_500_000),
  MAX_MATERIALS_PER_SUBJECT: toInt(process.env.MAX_MATERIALS_PER_SUBJECT, 50),
  MAX_SUBJECTS_PER_USER: toInt(process.env.MAX_SUBJECTS_PER_USER, 100),
  // Text extraction runs in a worker thread with these limits (protects against parser DoS).
  PARSER_TIMEOUT_MS: toInt(process.env.PARSER_TIMEOUT_MS, 60_000),
  PARSER_MAX_MEMORY_MB: toInt(process.env.PARSER_MAX_MEMORY_MB, 512),
  // Zip-bomb guard for .docx/.pptx: limits on the uncompressed size of the XML parts we read.
  ZIP_MAX_ENTRY_MB: toInt(process.env.ZIP_MAX_ENTRY_MB, 30),
  ZIP_MAX_TOTAL_MB: toInt(process.env.ZIP_MAX_TOTAL_MB, 150),
  // Free local OCR (tesseract.js, offline) for scanned PDFs without a text layer. Runs in the
  // background in a parser worker; pages and resolution are capped.
  OCR_ENABLED: toBool(process.env.OCR_ENABLED, true),
  // Scanned files one student may have waiting for / in OCR at once (they are recognised one by one).
  OCR_MAX_PENDING_PER_USER: Math.max(1, toInt(process.env.OCR_MAX_PENDING_PER_USER, 10)),
  OCR_MAX_PAGES: toInt(process.env.OCR_MAX_PAGES, 60),
  OCR_DPI: toInt(process.env.OCR_DPI, 200),
  OCR_TIMEOUT_MS: toInt(process.env.OCR_TIMEOUT_MS, 15 * 60_000),
  OCR_MAX_MEMORY_MB: toInt(process.env.OCR_MAX_MEMORY_MB, 1024),

  // Per user per day. They protect the server's CPU (local engine) or the owner's AI bill.
  DAILY_GENERATION_LIMIT: toInt(process.env.DAILY_GENERATION_LIMIT, 20),
  DAILY_GRADING_LIMIT: toInt(process.env.DAILY_GRADING_LIMIT, 500),

  // W3 (#14): comma-separated emails of administrators (applied at login, refresh and startup).
  ADMIN_EMAILS: Object.freeze(
    (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  ),

  AI_PROVIDER: resolveProvider(),
  AI_CHUNK_CHARS: toInt(process.env.AI_CHUNK_CHARS, 12_000),
  AI_MAX_TOPICS: toInt(process.env.AI_MAX_TOPICS, 15),
  AI_CONCURRENCY: toInt(process.env.AI_CONCURRENCY, 2),
  AI_REQUEST_TIMEOUT_MS: toInt(process.env.AI_REQUEST_TIMEOUT_MS, 120_000),
  // Local engine: generation runs in a worker thread with this time and heap limit.
  LOCAL_ENGINE_TIMEOUT_MS: toInt(process.env.LOCAL_ENGINE_TIMEOUT_MS, 120_000),
  LOCAL_ENGINE_MAX_MEMORY_MB: toInt(process.env.LOCAL_ENGINE_MAX_MEMORY_MB, 1024),

  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  ANTHROPIC_MODEL_SMART: process.env.ANTHROPIC_MODEL_SMART || 'claude-sonnet-5-5',
  ANTHROPIC_MODEL_FAST: process.env.ANTHROPIC_MODEL_FAST || 'claude-haiku-5-5',

  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  OPENAI_MODEL_SMART: process.env.OPENAI_MODEL_SMART || 'gpt-5',
  OPENAI_MODEL_FAST: process.env.OPENAI_MODEL_FAST || 'gpt-5-mini',

  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL_SMART: process.env.GEMINI_MODEL_SMART || 'gemini-2.5-pro',
  GEMINI_MODEL_FAST: process.env.GEMINI_MODEL_FAST || 'gemini-2.5-flash',

  // Optional: see services/answerAi. Uses the API key of that company above.
  ANSWER_AI: answerAi,
  ANSWER_AI_MODEL: (process.env.ANSWER_AI_MODEL || '').trim() || ANSWER_AI_MODELS[answerAi] || '',
  // Requests per day (UTC) for the whole installation; after that the local AI answers.
  ANSWER_AI_DAILY_LIMIT: Math.max(0, toInt(process.env.ANSWER_AI_DAILY_LIMIT, 200)),
  // free: the company may use the texts to improve its products (the privacy policy says so). paid: it may not.
  ANSWER_AI_PLAN: answerAiPlan === 'paid' ? 'paid' : 'free',
  /** A free plan at a public address: see services/answerAi/region.js. */
  ANSWER_AI_FREE_ONLINE:
    Boolean(answerAi) && answerAiPlan !== 'paid' && publicAddresses([...(process.env.CLIENT_URL || '').split(',').map((address) => address.trim()).filter(Boolean), process.env.APP_URL].filter(Boolean)).length > 0,
  /** The name of the missing key when ANSWER_AI is chosen without it. */
  ANSWER_AI_MISSING_KEY: answerAiWanted && !answerAi ? answerAiKey : '',

  // R3-C: optional free local AI with Ollama (https://ollama.com), running on the same computer.
  // local (default): only the local engine. hybrid: the local engine builds the pack, then Ollama
  // translates notes, writes simple explanations and grades open answers (never blocks the pack).
  AI_MODE: (process.env.AI_MODE || '').trim().toLowerCase() || 'local',
  OLLAMA_URL: (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').trim().replace(/\/+$/, ''),
  OLLAMA_MODEL_SMART: process.env.OLLAMA_MODEL_SMART || 'gemma3:4b',
  OLLAMA_MODEL_FAST: process.env.OLLAMA_MODEL_FAST || 'gemma3:4b',
  // CPU inference is slow: one request at a time, generous timeouts.
  OLLAMA_TIMEOUT_MS: toInt(process.env.OLLAMA_TIMEOUT_MS, 300_000),
  OLLAMA_GRADING_TIMEOUT_MS: toInt(process.env.OLLAMA_GRADING_TIMEOUT_MS, 90_000),
  OLLAMA_CONCURRENCY: Math.max(1, toInt(process.env.OLLAMA_CONCURRENCY, 1)),
  OLLAMA_NUM_CTX: toInt(process.env.OLLAMA_NUM_CTX, 8192),
  OLLAMA_KEEP_ALIVE: process.env.OLLAMA_KEEP_ALIVE || '10m',
  OLLAMA_GRADING: toBool(process.env.OLLAMA_GRADING, true),
  OLLAMA_HEALTH_CACHE_MS: toInt(process.env.OLLAMA_HEALTH_CACHE_MS, 15_000),

  // R3-B (email: password reset + verification). Without SMTP_HOST, emails go to the dev outbox
  // (server console + MailOutbox collection, Admin → Outbox), so localhost works without an email account.
  SMTP_HOST: (process.env.SMTP_HOST || '').trim(),
  SMTP_PORT: toInt(process.env.SMTP_PORT, 587),
  SMTP_SECURE: toBool(process.env.SMTP_SECURE, false),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  MAIL_FROM: process.env.MAIL_FROM || 'PrepMate <no-reply@prepmate.local>',
  // Public address of the app, used in email links (defaults to the first CLIENT_URL).
  APP_URL: (process.env.APP_URL || (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0]).trim().replace(/\/+$/, ''),
  // R3-B (privacy policy / terms): who runs this installation and where its data lives.
  OPERATOR_NAME: process.env.OPERATOR_NAME || 'PrepMate operator',
  OPERATOR_EMAIL: process.env.OPERATOR_EMAIL || 'operator@example.com',
  DATA_LOCATION: process.env.DATA_LOCATION || 'MongoDB Atlas, Frankfurt (Germany, EU) region',
});

/**
 * Fail fast on configuration that would be insecure or broken in production.
 * Called from server.js before the app starts listening.
 */
export const assertEnv = () => {
  const problems = [];
  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.length < 32) {
    if (!usesDevDefaults) problems.push(`JWT_ACCESS_SECRET must be set (32+ chars) when NODE_ENV=${env.NODE_ENV}`);
  }
  if (!env.JWT_REFRESH_SECRET || env.JWT_REFRESH_SECRET.length < 32) {
    if (!usesDevDefaults) problems.push(`JWT_REFRESH_SECRET must be set (32+ chars) when NODE_ENV=${env.NODE_ENV}`);
  }
  if (env.DATABASE_URL && !/^postgres(ql)?:\/\/[^\s/@]+@[^\s/]+/.test(env.DATABASE_URL)) {
    problems.push('DATABASE_URL must look like postgresql://user@host:5432/postgres');
  }
  if (env.DATABASE_URL.toLowerCase().includes('supabase') && /^sb_(publishable|secret)_/.test(env.DATABASE_PASSWORD)) {
    problems.push('DATABASE_PASSWORD must be the database password, not an API key of Supabase');
  }
  if (!AI_PROVIDERS.includes(env.AI_PROVIDER)) {
    problems.push(`AI_PROVIDER "${env.AI_PROVIDER}" is not one of ${AI_PROVIDERS.join('|')}`);
  }
  if (isProduction && env.AI_PROVIDER === 'mock') {
    problems.push('AI_PROVIDER=mock is not allowed in production; use AI_PROVIDER=local (free) or a paid provider with its API key');
  }
  const keyFor = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY' };
  const requiredKey = keyFor[env.AI_PROVIDER];
  if (requiredKey && !env[requiredKey]) {
    problems.push(`${requiredKey} is required when AI_PROVIDER=${env.AI_PROVIDER}`);
  }
  if (env.ANSWER_AI && !ANSWER_AI_PROVIDERS.includes(env.ANSWER_AI)) {
    problems.push(`ANSWER_AI "${env.ANSWER_AI}" is not one of ${ANSWER_AI_PROVIDERS.join('|')}`);
  }
  if (!AI_MODES.includes(env.AI_MODE)) {
    problems.push(`AI_MODE "${env.AI_MODE}" is not one of ${AI_MODES.join('|')}`);
  } else if (env.AI_MODE === 'hybrid' && env.AI_PROVIDER !== 'local') {
    problems.push('AI_MODE=hybrid needs AI_PROVIDER=local (the local engine builds the pack, Ollama enhances it)');
  }
  if (!/^https?:\/\/[^\s/]+/.test(env.OLLAMA_URL)) problems.push('OLLAMA_URL must be an http(s) URL, e.g. http://127.0.0.1:11434');
  if (!/^https?:\/\/[^\s/]+/.test(env.APP_URL)) problems.push('APP_URL must be an http(s) URL, e.g. https://prepmate.example.com');
  const online = publicAddresses([...env.CLIENT_URL.split(',').map((address) => address.trim()), env.APP_URL]);
  if (env.ANSWER_AI && !['free', 'paid'].includes(answerAiPlan) && online.length) {
    problems.push('ANSWER_AI_PLAN must be set to free or paid when other people can open PrepMate: on a free plan the company may use their texts');
  }
  if (isProduction) {
    if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be two different values');
    }
    if (online.some((address) => !address.startsWith('https://'))) {
      problems.push('CLIENT_URL and APP_URL must begin with https:// (passwords and session cookies need an encrypted connection)');
    }
    // The privacy policy and the terms print these, so a default would be a false statement.
    const { OPERATOR_NAME, OPERATOR_EMAIL, DATA_LOCATION } = process.env;
    for (const [name, value] of Object.entries({ OPERATOR_NAME, OPERATOR_EMAIL, DATA_LOCATION })) {
      if (!value?.trim()) problems.push(`${name} must be set in production: the privacy policy shows it`);
    }
    if (/@example\.(com|org|net)$/i.test(env.OPERATOR_EMAIL.trim())) {
      problems.push('OPERATOR_EMAIL must be a real address in production: people write to it about their data');
    }
  } else if (usesDevDefaults && !isTest && online.length) {
    problems.push(`NODE_ENV=production must be set when PrepMate has a public address (${online[0]})`);
  }
  if (problems.length) {
    throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  }
};
