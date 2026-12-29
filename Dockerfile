# Stage 1: Build TypeScript packages & Vite React Studio UI
FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/uzbek-nlp/package.json packages/uzbek-nlp/
COPY packages/tts-core/package.json packages/tts-core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm install --no-audit --no-fund

COPY packages ./packages
COPY apps ./apps

RUN npm run build

# Stage 2: Lean Render runtime (Node 22 + ffmpeg + Python edge-tts)
FROM node:22-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      python3 \
      python3-venv \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip edge-tts

ENV NODE_ENV=production \
    PORT=3000 \
    EDGE_TTS_PYTHON=/opt/venv/bin/python \
    STORAGE_DIR=/app/storage

COPY package.json package-lock.json ./
COPY packages/uzbek-nlp/package.json packages/uzbek-nlp/
COPY packages/tts-core/package.json packages/tts-core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm ci --omit=dev --workspace=@ovozlab/server --workspace=@ovozlab/tts-core --workspace=@ovozlab/uzbek-nlp --no-audit --no-fund

COPY --from=builder /app/packages/uzbek-nlp/dist packages/uzbek-nlp/dist
COPY --from=builder /app/packages/tts-core/dist packages/tts-core/dist
COPY --from=builder /app/apps/server/dist apps/server/dist
COPY --from=builder /app/apps/web/dist apps/web/dist

RUN mkdir -p /app/storage && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
