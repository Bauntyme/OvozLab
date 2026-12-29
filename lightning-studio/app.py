"""
OvozLab — Lightning AI Studio T4 GPU Server (22 soat/oy BEPUL, karta shart emas!)
Render'dagi hf-space.ts (@gradio/client) bilan 100% bir xil API contract (/synthesize).

Ishga tushirish:
  bash lightning-studio/setup.sh
  HF_SPACE_API_SECRET=<sizning-parol> GRADIO_SHARE=1 python3 lightning-studio/app.py
"""

import asyncio
import concurrent.futures
import hmac
import json
import os
import random
import subprocess
import sys
import tempfile
import traceback
import types
import uuid
from pathlib import Path
from typing import Optional

import gradio as gr
import numpy as np
import soundfile as sf

# Training-only stubs (cosyvoice.dataset.processor import qiladi, inference'da ishlatilmaydi!)
if "pyworld" not in sys.modules:
    try:
        import pyworld  # noqa: F401
    except ModuleNotFoundError:
        sys.modules["pyworld"] = types.ModuleType("pyworld")
if "pyarrow.parquet" not in sys.modules:
    try:
        import pyarrow.parquet  # noqa: F401
    except ModuleNotFoundError:
        _pa = types.ModuleType("pyarrow")
        _pq = types.ModuleType("pyarrow.parquet")
        _pa.parquet = _pq
        sys.modules["pyarrow"] = _pa
        sys.modules["pyarrow.parquet"] = _pq

import torch
import torchaudio

# torchaudio 2.9+ dagi torchcodec / backend='soundfile' xatosini 100% oldini olish
def _safe_ta_load(path, backend=None, **kwargs):
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    return torch.from_numpy(data.T.copy()), int(sr)

torchaudio.load = _safe_ta_load

API_SECRET = os.getenv("HF_SPACE_API_SECRET", "").strip()
GRADIO_SHARE = os.getenv("GRADIO_SHARE", "1").strip() in ("1", "true", "yes")
PORT = int(os.getenv("PORT", "7860"))

BASE_DIR = Path(__file__).parent
ASSETS_DIR = BASE_DIR / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR = Path(tempfile.gettempdir()) / "ovozlab_outputs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

COSY_DIR = BASE_DIR / "CosyVoice"
MATCHA_DIR = COSY_DIR / "third_party" / "Matcha-TTS"
NAVOIY_DIR = BASE_DIR / "navoiy-tts"
BASE_MODEL_DIR = COSY_DIR / "pretrained_models" / "CosyVoice2-0.5B"
CHECKPOINT_PATH = NAVOIY_DIR / "emotion_600h_joint.pt"

VOICE_PRESETS = {
    "female_nilufar": {
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+0%",
        "edge_pitch": "+0Hz",
        "seed_text": "Assalomu alaykum! Bugun siz bilan juda muhim va foydali mavzuni iliq suhbat shaklida ko'rib chiqamiz.",
    },
    "female_sevara": {
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+3%",
        "edge_pitch": "+0Hz",
        "seed_text": "Salom do'stlar! Yangi g'oyalar va qiziqarli yangiliklar bilan sizlarni xursand qilishdan mamnunman!",
    },
    "male_davron": {
        "edge_voice": "uz-UZ-SardorNeural",
        "edge_rate": "+0%",
        "edge_pitch": "+0Hz",
        "seed_text": "Assalomu alaykum! Biz bugun o'zbek tilidagi zamonaviy sun'iy intellekt texnologiyalari haqida suhbatlashamiz.",
    },
    "male_umid": {
        "edge_voice": "uz-UZ-SardorNeural",
        "edge_rate": "-4%",
        "edge_pitch": "+0Hz",
        "seed_text": "Qadim zamonlarda, tog'lar ortidagi go'zal bir vodiy bo'ylab sokin daryo oqar edi.",
    },
}

EMOTION_ALIASES = {
    "warm": "warm", "iliq": "warm", "gentle": "gentle", "mehribon": "warm",
    "happy": "happy", "xursand": "happy", "cheerful": "happy", "laughs": "happy",
    "excited": "excited", "calm": "calm", "xotirjam": "calm", "sokin": "calm",
    "neutral": "calm", "serious": "calm", "jiddiy": "calm", "sad": "sad",
    "xafa": "sad", "g'amgin": "sad", "angry": "angry", "jahldor": "angry",
    "surprised": "surprised", "hayratda": "surprised", "whisper": "whispers",
    "whispers": "whispers", "whispering": "whispers", "pichirlab": "whispers",
    "nervous": "nervous", "scared": "scared", "tired": "tired",
    "sighs": "sighs", "sarcastic": "sarcastic",
}


def _run_edge_tts_isolated(text: str, voice: str, rate: str, pitch: str, mp3_path: str):
    import edge_tts

    async def _gen():
        comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
        await comm.save(mp3_path)

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(lambda: asyncio.run(_gen())).result(timeout=60)


def _ensure_preset_wav(preset_id: str) -> str:
    meta = VOICE_PRESETS.get(preset_id) or VOICE_PRESETS["female_nilufar"]
    wav_path = ASSETS_DIR / f"{preset_id}.wav"
    if wav_path.exists() and wav_path.stat().st_size > 1000:
        return str(wav_path)
    mp3_path = ASSETS_DIR / f"{preset_id}.mp3"
    _run_edge_tts_isolated(
        meta["seed_text"], meta["edge_voice"], meta["edge_rate"], meta["edge_pitch"], str(mp3_path)
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(mp3_path), "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(wav_path),
        ],
        check=True,
    )
    mp3_path.unlink(missing_ok=True)
    return str(wav_path)


def _normalize_ref_wav(raw_path: str) -> str:
    out_path = OUT_DIR / f"ref_{uuid.uuid4().hex}.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(raw_path), "-t", "25", "-ar", "24000", "-ac", "1",
            "-c:a", "pcm_s16le", str(out_path),
        ],
        check=True,
    )
    return str(out_path)


def _unwrap_state_dict(value):
    if not isinstance(value, dict):
        return value
    for key in ("state_dict", "model", "llm"):
        nested = value.get(key)
        if isinstance(nested, dict):
            return _unwrap_state_dict(nested)
    return value


def _load_emotions_map(emotions_path: Path) -> dict:
    entries = json.loads(emotions_path.read_text(encoding="utf-8"))
    lookup = {}
    for entry in entries:
        lookup[entry["uz"].lower()] = entry
        for tag in entry["tag"].replace("[", " ").replace("]", " ").split():
            lookup[tag.lower()] = entry
    return lookup


def _load_navoiy_warm():
    if not torch.cuda.is_available():
        raise RuntimeError("GPU topilmadi! Lightning Studio'da T4 GPU ni yoqing.")
    for p in (COSY_DIR, MATCHA_DIR, NAVOIY_DIR):
        sp = str(p.resolve())
        if sp not in sys.path:
            sys.path.insert(0, sp)

    from cosyvoice.cli.cosyvoice import CosyVoice2
    from uztts.normalize import normalize

    print(f"[OvozLab Lightning] GPU={torch.cuda.get_device_name(0)}, torch={torch.__version__}, torchaudio={torchaudio.__version__}")
    print("[OvozLab Lightning] Navoiy TTS GPU VRAM ga yuklanmoqda...")
    model = CosyVoice2(str(BASE_MODEL_DIR.resolve()), load_jit=False, load_trt=False, fp16=True)
    state = torch.load(str(CHECKPOINT_PATH.resolve()), map_location="cpu", weights_only=True)
    model.model.llm.load_state_dict(_unwrap_state_dict(state), strict=False)
    model.model.llm.eval()
    emotions = _load_emotions_map(NAVOIY_DIR / "emotions_40h.json")
    print("[OvozLab Lightning] TAYYOR! Model VRAM da kutib turibdi.")
    return model, emotions, normalize


MODEL, EMOTIONS, UZ_NORMALIZE = _load_navoiy_warm()

for _p in VOICE_PRESETS:
    try:
        _ensure_preset_wav(_p)
    except Exception as _e:
        print(f"[OvozLab] Seed ogohlantirish ({_p}): {_e}")


def synthesize(
    text: str,
    voice_preset: str = "female_nilufar",
    emotion: str = "warm",
    speed: float = 1.0,
    reference_audio: Optional[str] = None,
    secret_key: str = "",
):
    if API_SECRET and not hmac.compare_digest(API_SECRET, (secret_key or "").strip()):
        return None, "Ruxsat yo'q: HF_SPACE_API_SECRET noto'g'ri."

    clean_text = (text or "").strip()
    if not clean_text:
        return None, "Matn bo'sh."

    try:
        ref_path = _normalize_ref_wav(reference_audio) if reference_audio else _ensure_preset_wav(voice_preset)
        safe_em = EMOTION_ALIASES.get((emotion or "warm").strip().lower(), "warm")
        entry = EMOTIONS.get(safe_em) or EMOTIONS.get("warm") or next(iter(EMOTIONS.values()))
        norm_text = UZ_NORMALIZE(clean_text, mode="infer")
        instruction = entry["instruct"].strip() + "<|endofprompt|>"

        seed = random.randint(1, 2_000_000)
        random.seed(seed)
        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)

        chunks = []
        with torch.inference_mode():
            for result in MODEL.inference_instruct2(
                norm_text,
                instruction,
                str(Path(ref_path).resolve()),
                stream=False,
                speed=max(0.7, min(1.3, float(speed or 1.0))),
            ):
                chunks.append(result["tts_speech"].detach().cpu().to(torch.float32))

        if not chunks:
            return None, "Model audio qaytarmadi."

        out_wav = OUT_DIR / f"ovoz_{uuid.uuid4().hex}.wav"
        audio = torch.cat(chunks, dim=1)
        sf.write(str(out_wav), audio.squeeze(0).numpy().astype(np.float32), 24000)
        dur = audio.shape[-1] / 24000
        return str(out_wav), f"OK (navoiy-T4, {voice_preset}, {safe_em}, {dur:.1f}s)"
    except Exception as exc:
        traceback.print_exc()
        return None, f"Sintez xatosi: {type(exc).__name__}: {exc}"


with gr.Blocks(title="OvozLab — Navoiy TTS (Lightning T4)", theme=gr.themes.Soft()) as demo:
    gr.Markdown(
        "# 🎙️ OvozLab — Navoiy TTS (Lightning AI T4 GPU)\n"
        "Model GPU VRAM da doim tayyor — qiz bola (`female_nilufar`, `female_sevara`), erkak (`male_davron`, `male_umid`) va klonlash!"
    )
    with gr.Row():
        with gr.Column(scale=2):
            text_in = gr.Textbox(
                label="O‘zbekcha matn",
                lines=5,
                value="Assalomu alaykum! Bugun siz bilan o‘zbek tilida juda tiniq ovoz yaratishni sinab ko‘ramiz.",
            )
            voice_in = gr.Dropdown(label="Ovoz", choices=list(VOICE_PRESETS.keys()), value="female_nilufar")
            with gr.Row():
                emotion_in = gr.Dropdown(
                    label="Hissiyot",
                    choices=["warm", "calm", "happy", "excited", "sad", "angry", "surprised", "whispers", "nervous", "tired", "sarcastic"],
                    value="warm",
                )
                speed_in = gr.Slider(label="Tezlik", minimum=0.75, maximum=1.25, step=0.05, value=1.0)
            ref_in = gr.Audio(label="Maxsus ovoz namunasi (ixtiyoriy, klonlash uchun)", type="filepath")
            secret_in = gr.Textbox(label="API Secret (ixtiyoriy)", type="password", value="")
            btn = gr.Button("Ovoz yaratish", variant="primary")
        with gr.Column(scale=1):
            audio_out = gr.Audio(label="Natija", type="filepath")
            status_out = gr.Textbox(label="Holat")

    btn.click(
        fn=synthesize,
        inputs=[text_in, voice_in, emotion_in, speed_in, ref_in, secret_in],
        outputs=[audio_out, status_out],
        api_name="synthesize",
    )

if __name__ == "__main__":
    demo.queue(max_size=24).launch(
        server_name="0.0.0.0",
        server_port=PORT,
        share=GRADIO_SHARE,
        ssr_mode=False,
    )
