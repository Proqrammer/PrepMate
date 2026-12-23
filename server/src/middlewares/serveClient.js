import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const API_PREFIX = '/api';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const isApiPath = (urlPath) => urlPath === API_PREFIX || urlPath.startsWith(`${API_PREFIX}/`);

/**
 * Same-origin deployment (SERVE_CLIENT=true): serves the built Vite client and falls back to
 * index.html for client-side routes. Mounted after the API routes and before the JSON 404, so
 * unknown /api paths still get the JSON error.
 */
export const serveClient = (distDir = env.CLIENT_DIST_DIR) => {
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    logger.warn(`SERVE_CLIENT is on but ${indexFile} does not exist; run "npm run build" in client/`);
  }

  const router = Router();

  router.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.startsWith(path.join(distDir, 'assets') + path.sep)) {
          // Vite fingerprints everything in assets/, so it can be cached forever.
          res.setHeader('Cache-Control', `public, max-age=${ONE_YEAR_SECONDS}, immutable`);
        } else if (['index.html', 'sw.js', 'push-sw.js', 'manifest.webmanifest'].includes(path.basename(filePath))) {
          // W2-B (PWA): the service worker and manifest must be revalidated so updates are found.
          res.setHeader('Cache-Control', 'no-cache');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    }),
  );

  // SPA fallback: any other GET/HEAD outside /api that does not look like a file gets index.html.
  router.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || isApiPath(req.path) || path.extname(req.path)) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexFile, (err) => {
      if (err) next(err.status === 404 || err.code === 'ENOENT' ? undefined : err);
    });
  });

  return router;
};
