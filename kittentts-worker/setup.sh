#!/usr/bin/env bash
set -euo pipefail

echo "=== [1/3] ffmpeg & tizim tekshiruvi ==="
command -v ffmpeg >/dev/null || (apt-get update -qq && apt-get install -y -qq ffmpeg)

echo "=== [2/3] KittenTTS 2 paketlari (Colab/Lightning torch ga tegmaydi!) ==="
if ! command -v uv >/dev/null 2>&1; then
  pip install -q uv
fi

uv pip install --system --no-upgrade \
  "kittenml" \
  "gradio==5.16.0" \
  "pydantic==2.10.6" \
  "soundfile>=0.13.1"

echo "=== [3/3] KittenTTS 2 modelni tekshirish ==="
python3 - <<'PY'
import torch
from kittenml import KittenTTS
m = KittenTTS("KittenML/kitten-tts-2")
print("KITTENTTS_OK | voices:", len(m.available_voices), "| sr:", m.sample_rate, "| cuda:", torch.cuda.is_available())
PY
