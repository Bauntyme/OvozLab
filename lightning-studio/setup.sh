#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
echo "=== [1/4] tizim ffmpeg tekshiruvi ==="
if ! command -v ffmpeg >/dev/null 2>&1; then
  sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg
fi

echo "=== [2/4] Kerakli paketlar (Lightning pre-installed CUDA torch'ga tegmaydi!) ==="
pip install -q --no-cache-dir \
  "setuptools<81" \
  "gradio==5.16.0" \
  "pydantic==2.10.6" \
  "huggingface_hub==0.36.2" \
  "numpy==1.26.4" \
  "transformers==4.51.3" \
  "diffusers>=0.32.2,<0.35" \
  "conformer==0.3.2" \
  "x-transformers==2.11.24" \
  "HyperPyYAML==1.2.3" \
  "hydra-core==1.3.2" \
  "omegaconf==2.3.0" \
  "inflect==7.3.1" \
  "librosa==0.10.2" \
  "lightning==2.2.4" \
  "modelscope>=1.20.0" \
  "networkx==3.1" \
  "onnxruntime>=1.19.0,<1.22" \
  "openai-whisper>=20250625" \
  "pyarrow>=18.0.0" \
  "regex>=2024.0.0" \
  "soundfile==0.12.1" \
  "matplotlib>=3.7.5" \
  "rich>=13.7.1" \
  "scipy>=1.11.0" \
  "einops>=0.6.1" \
  "Unidecode>=1.3.7" \
  "gdown>=5.1.0" \
  "wget>=3.2" \
  "tqdm>=4.66.0" \
  "tiktoken>=0.7.0" \
  "more-itertools>=10.0.0" \
  "numba>=0.58.0" \
  "edge-tts>=7.0.0"

# Mos torchaudio (agar yo'q bo'lsa, torch versiyasini o'zgartirmasdan!)
python3 - <<'PY'
import subprocess, sys
try:
    import torchaudio
    print("torchaudio OK:", torchaudio.__version__)
except Exception:
    import torch
    v = torch.__version__.split("+")[0]
    cu = torch.__version__.split("+")[1] if "+" in torch.__version__ else ""
    if cu.startswith("cu"):
        r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--no-deps", f"torchaudio=={v}", "--index-url", f"https://download.pytorch.org/whl/{cu}"])
        if r.returncode != 0:
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--no-deps", "torchaudio<2.12", "--index-url", f"https://download.pytorch.org/whl/{cu}"], check=True)
    else:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--no-deps", f"torchaudio=={v}"], check=True)
PY

echo "=== [3/4] CosyVoice + Navoiy TTS modellari yuklanmoqda (diskda saqlanadi!) ==="
if [ ! -f "CosyVoice/cosyvoice/cli/cosyvoice.py" ]; then
  git clone --recursive https://github.com/FunAudioLLM/CosyVoice.git CosyVoice
  git -C CosyVoice checkout 074ca6dc9e80a2f424f1f74b48bdd7d3fea531cc
  git -C CosyVoice submodule update --init --recursive
fi

python3 - <<'PY'
from pathlib import Path
from huggingface_hub import snapshot_download

if not Path("navoiy-tts/emotion_600h_joint.pt").exists():
    snapshot_download("aisha-org/navoiy-tts", local_dir="navoiy-tts")
if not Path("CosyVoice/pretrained_models/CosyVoice2-0.5B/cosyvoice2.yaml").exists():
    snapshot_download(
        "FunAudioLLM/CosyVoice2-0.5B",
        revision="eec1ae6c79877dbd9379285cf8789c9e0879293d",
        local_dir="CosyVoice/pretrained_models/CosyVoice2-0.5B",
    )
print("MODELLAR TAYYOR!")
PY

echo "=== [4/4] Import tekshiruvi ==="
python3 - <<'PY'
import torch, torchaudio, gradio, librosa, soundfile, onnxruntime, whisper, diffusers, transformers, conformer, hyperpyyaml, hydra, omegaconf, inflect, matplotlib, rich, pyarrow, regex
print("ALL_IMPORTS_OK | torch:", torch.__version__, "| cuda:", torch.cuda.is_available(), "| torchaudio:", torchaudio.__version__)
PY

echo ""
echo "=== TAYYOR! Endi shunday ishga tushiring: ==="
echo "HF_SPACE_API_SECRET='<render-dagi-parol>' GRADIO_SHARE=1 python3 app.py"
