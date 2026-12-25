import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import './config/db.js';
import { env } from './config/env.js';
import { INLINE_SCRIPT_HASHES } from './config/inlineScripts.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { notFound } from './middlewares/notFound.js';
import { apiLimiter } from './middlewares/rateLimiters.js';
import { serveClient } from './middlewares/serveClient.js';
import apiRoutes from './routes/index.js';
import { rememberCountry } from './services/answerAi/region.js';

const allowedOrigins = env.CLIENT_URL.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const app = express();

app.disable('x-powered-by');
if (env.isProduction) app.set('trust proxy', 1);

// CSP fits the built client (SERVE_CLIENT): scripts, fonts (self-hosted @fontsource) and API calls are
// same-origin; 'unsafe-inline' styles cover runtime style attributes. HTTPS upgrade only in production.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...INLINE_SCRIPT_HASHES],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        mediaSrc: ["'self'", 'blob:'], // read-aloud
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: env.isProduction ? [] : null,
      },
    },
  }),
);
app.use(cors({ origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins, credentials: true }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.use('/api/v1', apiLimiter, rememberCountry, apiRoutes);

if (env.SERVE_CLIENT) app.use(serveClient());

app.use(notFound);
app.use(errorHandler);

export default app;
