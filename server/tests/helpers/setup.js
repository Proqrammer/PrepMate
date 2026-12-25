/**
 * Shared API-test setup. Import this module FIRST in every API test file: it configures the
 * environment before any application module (and therefore config/env.js) is loaded.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'local';
process.env.UPLOAD_DIR ||= path.join(os.tmpdir(), `prepmate-test-uploads-${process.pid}`);
/**
 * Each test file runs in its own process; give each its own database so files can run in
 * parallel without interfering. Falls back to the URI as given if it cannot be parsed.
 */
const perProcessUri = (uri) => {
  if (!uri) return '';
  try {
    const url = new URL(uri);
    const base = url.pathname.replace(/^\//, '') || 'prepmate_test';
    url.pathname = `/${base}_${process.pid}`;
    return url.toString();
  } catch {
    return uri;
  }
};

export const DB_URI = perProcessUri(process.env.MONGODB_URI_TEST);
if (DB_URI) process.env.MONGODB_URI = DB_URI;
/** Without MONGODB_URI_TEST the tests use a database in memory (memoryDb.js), so they run on every computer. */
const IN_MEMORY = !DB_URI && !process.env.DATABASE_URL_TEST;
/** DATABASE_URL_TEST: a Postgres server only for tests; each test file gets a schema of its own there. */
const ON_POSTGRES = Boolean(process.env.DATABASE_URL_TEST);
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || ''; // never the real one
process.env.DATABASE_SCHEMA = `test_${process.pid}`;
if (IN_MEMORY) process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/memory'; // never a real database
/** Pass as `{ skip }` to describe(). */
export const skip = false;

export const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));

let context = null;

/**
 * Connects to the test database (dropping it first), optionally starts the generation queue,
 * and returns { app, request, models, mongoose }.
 */
export const startTestApp = async ({ withQueue = false } = {}) => {
  const [{ default: request }, mongooseModule, { connectDB, disconnectDB }, { app }, models] = await Promise.all([
    import('supertest'),
    import('mongoose'),
    import('../../src/config/db.js'),
    import('../../src/app.js'),
    import('../../src/models/index.js'),
  ]);
  const mongoose = mongooseModule.default;
  if (IN_MEMORY) (await import('./memoryDb.js')).useMemoryDatabase();
  await connectDB(DB_URI);
  await mongoose.connection.dropDatabase();
  // Recreate the indexes removed by dropDatabase (init() alone is cached per model and would not).
  // MongoDB-compatible servers without some index options (FerretDB 1.x: partialFilterExpression,
  // error 238 NotImplemented) only lose that index; the app has service-level fallbacks for it.
  if (!IN_MEMORY && !ON_POSTGRES) await Promise.all(
    Object.values(models)
      .filter((m) => typeof m?.createIndexes === 'function')
      .map((m) =>
        m.createIndexes().catch((err) => {
          if (err?.code !== 238) throw err;
        }),
      ),
  );

  let queue = null;
  if (withQueue) {
    queue = await import('../../src/jobs/queue.js');
    await queue.initQueue();
  }
  context = { app, request, models, mongoose, queue, disconnectDB };
  return context;
};

export const stopTestApp = async () => {
  if (!context) return;
  const { mongoose, queue, disconnectDB } = context;
  context = null;
  if (queue) await queue.stopQueue();
  // R3-B: emails are delivered in the background; let them finish before the database goes away.
  await (await import('../../src/services/mail/index.js')).flushMail();
  await mongoose.connection.dropDatabase();
  await disconnectDB();
  await fs.rm(process.env.UPLOAD_DIR, { recursive: true, force: true });
};

let userCounter = 0;

/** Registers a fresh user; returns { user, accessToken, cookie, auth } where auth is the header value. */
export const registerUser = async (request, app, overrides = {}) => {
  userCounter += 1;
  const body = {
    name: 'Test Student',
    email: `student${userCounter}-${Date.now()}@example.com`,
    password: 'Secret123',
    acceptTerms: true, // R3-B: required for new accounts
    confirmAge: true,
    ...overrides,
  };
  const res = await request(app).post('/api/v1/auth/register').send(body).expect(201);
  // The confirmation email is stored in the background and writes to the user document. FerretDB rewrites
  // whole documents, so a test that updates the user meanwhile could lose its change: wait for it.
  await (await import('../../src/services/mail/index.js')).flushMail();
  const cookie = res.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='));
  return {
    user: res.body.user,
    accessToken: res.body.accessToken,
    auth: `Bearer ${res.body.accessToken}`,
    cookie,
    password: body.password,
    email: body.email,
  };
};

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
