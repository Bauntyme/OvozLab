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

# Stage 2: Lean Render runtime (Node 22 + ffmpeg + Python Gapiring v2 24/7 CPU)
FROM node:22-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      python3 \
      python3-venv \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV HF_HOME=/app/hf_cache \
    ORT_DISABLE_TELEMETRY=1 \
    HF_HUB_DISABLE_TELEMETRY=1

RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip "tokenizers>=0.20,<0.23" "gapiring==0.2.1" \
    && mkdir -p /app/hf_cache \
    && /opt/venv/bin/python -c "from gapiring import Gapiring; t = Gapiring('edge', threads=1); d = t.save('/tmp/gapiring_smoke.wav', 'Assalomu alaykum.', voice='m1', role='narrator', manner='news', serious=True); assert d > 0.3, f'Bad smoke dur: {d}'; import os; os.remove('/tmp/gapiring_smoke.wav'); print('GAPIRING_SMOKE_OK', round(d, 2))"

ENV NODE_ENV=production \
    PORT=3000 \
    GAPIRING_PYTHON=/opt/venv/bin/python \
    GAPIRING_MODEL=edge \
    GAPIRING_SCRIPT_PATH=/app/scripts/gapiring_synth.py \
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
COPY scripts/gapiring_synth.py scripts/gapiring_synth.py

RUN /opt/venv/bin/python -m py_compile scripts/gapiring_synth.py \
    && mkdir -p /app/storage && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
