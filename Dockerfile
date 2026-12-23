# PrepMate on a server without a graphics card: the API also serves the built web app (one address).
# Natural voices, Ollama, lecture recordings and the search model are not in this image. See docs/DEPLOY.md.

FROM node:22-bookworm-slim AS client
WORKDIR /build
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim AS server
WORKDIR /build
COPY server/package.json server/package-lock.json ./
# The optional packages are the (large) engines of the voices and the search model. `--omit=optional` would also leave out
# the Linux build of the canvas library, so they are taken out of the list; the lock file keeps the versions.
RUN npm pkg delete optionalDependencies && npm install --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=5000 \
    SERVE_CLIENT=true \
    CLIENT_DIST_DIR=/app/client/dist \
    AI_PROVIDER=local \
    AI_MODE=local \
    UPLOAD_DIR=/data/tmp \
    PUSH_KEYS_FILE=/data/push-keys.json \
    PAGES_DIR=/data/pages \
    BACKUP_DIR=/data/backups \
    VOICES_DIR=/data/voices
WORKDIR /app/server
COPY --from=server /build/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY --from=client /build/dist /app/client/dist
# Slide pictures and backups live in /data: mount a disk there that user 1000 (node) can write to.
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/v1/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.js"]
