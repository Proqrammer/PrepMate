import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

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

export const connectDB = async (uri = env.MONGODB_URI) => {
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
  if (mongoose.connection.readyState === 0) return;
  closing = true;
  try {
    await mongoose.disconnect();
  } finally {
    closing = false;
  }
};
