import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let postgres = null;

// Global query hardening. With sanitizeFilter on, any operator object inside a query filter
// (e.g. { status: { $in: [...] } }) is neutralised unless wrapped in mongoose.trusted().
mongoose.set('strictQuery', true);
mongoose.set('sanitizeFilter', true);

let listenersAttached = false;
let closing = false;

const attachListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('disconnected', () => {
    if (!closing) logger.warn('MongoDB disconnected');
  });
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err) => logger.error('MongoDB connection error', err));
};

const connectToPostgres = async () => {
  await import('../models/index.js'); // the tables follow from the models
  const { connectPostgres } = await import('../db/postgres.js');
  postgres = await connectPostgres({ url: env.DATABASE_URL, password: env.DATABASE_PASSWORD, schema: env.DATABASE_SCHEMA });
  logger.info(`Postgres connected (schema "${env.DATABASE_SCHEMA}")`);
  return mongoose.connection;
};

export const connectDB = async (uri = env.MONGODB_URI) => {
  if (env.DATABASE_URL) return connectToPostgres();
  attachListeners();
  closing = false;
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
    // Without it, the database named in the URI is used (as `npm run local` and `npm start` do).
    ...(env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : {}),
  });
  logger.info(`MongoDB connected (${mongoose.connection.name})`);
  return mongoose.connection;
};

export const disconnectDB = async () => {
  if (postgres) {
    await postgres.close();
    postgres = null;
    return;
  }
  if (mongoose.connection.readyState === 0) return;
  closing = true;
  try {
    await mongoose.disconnect();
  } finally {
    closing = false;
  }
};
