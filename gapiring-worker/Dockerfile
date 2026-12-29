FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/hf_cache \
    ORT_DISABLE_TELEMETRY=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    TOKENIZERS_PARALLELISM=false \
    GAPIRING_MODEL=edge \
    GAPIRING_THREADS=2 \
    GAPIRING_CHUNK_FRAMES=16

RUN pip install --no-cache-dir --upgrade pip \
      "tokenizers>=0.20,<0.23" \
      "gapiring==0.2.1" \
      "fastapi>=0.115,<1.0" \
      "uvicorn>=0.30,<1.0" \
      "numpy>=1.26,<3.0" \
    && mkdir -p /app/hf_cache \
    && python -c "from gapiring import Gapiring; t = Gapiring('edge', threads=2); d = t.save('/tmp/smoke.wav', 'Assalomu alaykum.', voice='m1', role='narrator', manner='news', serious=True); assert d > 0.3; import os; os.remove('/tmp/smoke.wav'); print('WORKER_SMOKE_OK', round(d, 2))"

COPY app.py /app/app.py

RUN useradd -m -u 1000 user && chown -R user:user /app
USER user

EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
