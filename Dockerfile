# PrepMate on a server without a graphics card: the API also serves the built web app (one address).
# Includes commercial-safe CPU engines for natural voices (Kokoro 82M Apache-2.0, Supertonic 3 OpenRAIL-M/MIT)
# and semantic question-to-slide matching (multilingual-e5-small MIT) when downloaded into /data/voices and /data/models.
# GPU-only helpers (Ollama, VoxCPM2 + Anadil LoRA, Whisper lecture transcription) stay optional outside this image.

FROM node:22-bookworm-slim AS client
WORKDIR /build
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim AS server
WORKDIR /build
COPY server/package.json server/package-lock.json ./
# Keep the bundled CPU ONNX Runtime binaries without downloading the optional CUDA 12 archive at install time.
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci --omit=dev --no-audit --no-fund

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
    VOICES_DIR=/data/voices \
    MODELS_DIR=/data/models
WORKDIR /app/server
COPY --from=server /build/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY --from=client /build/dist /app/client/dist
# Slide pictures, backups, and optional CPU voice/matching models live in /data (writable by user 1000 / node).
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/v1/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.js"]
