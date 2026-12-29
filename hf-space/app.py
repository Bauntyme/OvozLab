"""
OvozLab — Hugging Face ZeroGPU Space (100% Cloud, dinamik GPU duration)
Qo'llab-quvvatlaydi:
  - navoiy     : aisha-org/navoiy-tts (Apache-2.0, ungated, hissiyot + zero-shot klonlash)
  - sayro      : uzlm/sayro-tts-1.7B (gated, HF_TOKEN kerak)
  - chatterbox : abbos2332/uzbek-tts (gated, HF_TOKEN kerak)

MUHIM: ZeroGPU kvotani @spaces.GPU(duration=...) da e'lon qilingan vaqtdan yechadi.
Shuning uchun duration matn uzunligiga qarab DINAMIK hisoblanadi!
"""

import asyncio
import hmac
import os
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Optional

import gradio as gr
import soundfile as sf

try:
    import spaces  # Hugging Face ZeroGPU muhitida avtomatik mavjud
except Exception:
    class _DummySpaces:
        def GPU(self, duration=15):
            def decorator(fn):
                return fn
            return decorator
    spaces = _DummySpaces()

MODEL_BACKEND = os.getenv("MODEL_BACKEND", "navoiy").strip().lower()
API_SECRET = os.getenv("HF_SPACE_API_SECRET", "").strip()
HF_TOKEN = os.getenv("HF_TOKEN", "").strip() or None

BASE_DIR = Path(__file__).parent
ASSETS_DIR = BASE_DIR / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR = Path(tempfile.gettempdir()) / "ovozlab_outputs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Qiz bola va o'g'il bola ovoz profillari (startup'da 0 GPU-soniya bilan tayyorlanadi)
VOICE_PRESETS = {
    "female_nilufar": {
        "label": "Nilufar — Qiz bola / Ayol (iliq)",
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+0%",
        "edge_pitch": "+0Hz",  # Pitch-shift robotik ohang beradi — faqat 0Hz!
        "seed_text": "Assalomu alaykum! Bugun siz bilan juda muhim va foydali mavzuni iliq suhbat shaklida ko'rib chiqamiz.",
    },
    "female_sevara": {
        "label": "Sevara — Yosh qiz bola (quvnoq)",
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+3%",
        "edge_pitch": "+0Hz",  # Tabiiy tembr — real odam ovozini assets/female_sevara.wav qilib yuklash eng zo'ri!
        "seed_text": "Salom do'stlar! Yangi g'oyalar va qiziqarli yangiliklar bilan sizlarni xursand qilishdan mamnunman!",
    },
    "male_davron": {
        "label": "Davron — Yigit / Erkak (tabiiy)",
        "edge_voice": "uz-UZ-SardorNeural",
        "edge_rate": "+0%",
        "edge_pitch": "+0Hz",
        "seed_text": "Assalomu alaykum! Biz bugun o'zbek tilidagi zamonaviy sun'iy intellekt texnologiyalari haqida suhbatlashamiz.",
    },
    "male_umid": {
        "label": "Umid — Hikoyachi erkak (sokin)",
        "edge_voice": "uz-UZ-SardorNeural",
        "edge_rate": "-4%",
        "edge_pitch": "+0Hz",
        "seed_text": "Qadim zamonlarda, tog'lar ortidagi go'zal bir vodiy bo'ylab sokin daryo oqar edi.",
    },
}

_MODEL_STATE = {"loaded": False, "backend": None, "obj": None, "paths": {}}


def calc_gpu_duration(
    text: str,
    voice_preset: str = "female_nilufar",
    emotion: str = "warm",
    speed: float = 1.0,
    reference_audio: Optional[str] = None,
    secret_key: str = "",
) -> int:
    """
    ZeroGPU kvotasini tejash uchun dinamik duration (soniya).
    Qisqa gap -> 12s, o'rtacha -> 22s, uzun (450+ belgi) -> 45s.
    """
    length = len((text or "").strip())
    seconds = 10 + int(length / 32)
    return max(12, min(60, seconds))


def _ensure_preset_wav(preset_id: str) -> str:
    meta = VOICE_PRESETS.get(preset_id) or VOICE_PRESETS["female_nilufar"]
    wav_path = ASSETS_DIR / f"{preset_id}.wav"
    if wav_path.exists() and wav_path.stat().st_size > 1000:
        return str(wav_path)

    # Custom fayl bo'lmasa CPU'da edge-tts bilan toza 24kHz mono reference yaratamiz (0 GPU-soniya!)
    import edge_tts

    mp3_path = ASSETS_DIR / f"{preset_id}.mp3"

    async def _gen():
        comm = edge_tts.Communicate(
            meta["seed_text"],
            meta["edge_voice"],
            rate=meta["edge_rate"],
            pitch=meta["edge_pitch"],
        )
        await comm.save(str(mp3_path))

    asyncio.run(_gen())
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(mp3_path), "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(wav_path),
        ],
        check=True,
    )
    mp3_path.unlink(missing_ok=True)
    return str(wav_path)


def _check_secret(candidate: str) -> bool:
    if not API_SECRET:
        return True
    return hmac.compare_digest(API_SECRET, (candidate or "").strip())


def _setup_navoiy():
    from huggingface_hub import snapshot_download

    cosy_dir = BASE_DIR / "CosyVoice"
    navoiy_dir = BASE_DIR / "navoiy-tts"
    base_model_dir = cosy_dir / "pretrained_models" / "CosyVoice2-0.5B"

    if not cosy_dir.exists():
        subprocess.run(
            ["git", "clone", "--recursive", "https://github.com/FunAudioLLM/CosyVoice.git", str(cosy_dir)],
            check=True,
        )
        subprocess.run(
            ["git", "-C", str(cosy_dir), "checkout", "074ca6dc9e80a2f424f1f74b48bdd7d3fea531cc"],
            check=True,
        )
        subprocess.run(
            ["git", "-C", str(cosy_dir), "submodule", "update", "--init", "--recursive"],
            check=True,
        )
        subprocess.run(
            [sys.executable, "-m", "pip", "install", "-q", "-r", str(cosy_dir / "requirements.txt")],
            check=True,
        )

    if not navoiy_dir.exists():
        snapshot_download(
            repo_id="aisha-org/navoiy-tts",
            local_dir=str(navoiy_dir),
            token=HF_TOKEN,
        )
        req_file = navoiy_dir / "requirements.txt"
        if req_file.exists():
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_file)], check=True)

    if not base_model_dir.exists():
        snapshot_download(
            repo_id="FunAudioLLM/CosyVoice2-0.5B",
            revision="eec1ae6c79877dbd9379285cf8789c9e0879293d",
            local_dir=str(base_model_dir),
            token=HF_TOKEN,
        )

    _MODEL_STATE["loaded"] = True
    _MODEL_STATE["backend"] = "navoiy"
    _MODEL_STATE["paths"] = {
        "cosy_dir": str(cosy_dir),
        "base_model_dir": str(base_model_dir),
        "checkpoint": str(navoiy_dir / "emotion_600h_joint.pt"),
        "inference_py": str(navoiy_dir / "inference.py"),
    }


def _load_backend_if_needed():
    if _MODEL_STATE["loaded"]:
        return

    if MODEL_BACKEND == "sayro":
        import torch
        from qwen_tts.inference.qwen3_tts_model import Qwen3TTSModel

        tts = Qwen3TTSModel.from_pretrained(
            "uzlm/sayro-tts-1.7B",
            device_map="cuda:0",
            torch_dtype=torch.float16,
            token=HF_TOKEN,
        )
        _MODEL_STATE.update({"loaded": True, "backend": "sayro", "obj": tts})
        return

    if MODEL_BACKEND == "chatterbox":
        from chatterbox.tts import ChatterboxTTS

        tts = ChatterboxTTS.from_pretrained(device="cuda")
        _MODEL_STATE.update({"loaded": True, "backend": "chatterbox", "obj": tts})
        return

    # Default: aisha-org/navoiy-tts (Apache-2.0, ungated!)
    _setup_navoiy()


@spaces.GPU(duration=calc_gpu_duration)
def synthesize(
    text: str,
    voice_preset: str = "female_nilufar",
    emotion: str = "warm",
    speed: float = 1.0,
    reference_audio: Optional[str] = None,
    secret_key: str = "",
):
    if not _check_secret(secret_key):
        return None, "Ruxsat yo'q: HF_SPACE_API_SECRET noto'g'ri."

    clean_text = (text or "").strip()
    if not clean_text:
        return None, "Matn bo'sh."

    _load_backend_if_needed()
    ref_path = reference_audio if reference_audio else _ensure_preset_wav(voice_preset)
    out_wav = OUT_DIR / f"ovoz_{uuid.uuid4().hex}.wav"
    backend = _MODEL_STATE["backend"]

    try:
        if backend == "sayro":
            audio_arr, sr = _MODEL_STATE["obj"].generate(
                text=clean_text,
                language="uz",
                style=emotion or "neutral",
            )
            sf.write(str(out_wav), audio_arr, sr)
        elif backend == "chatterbox":
            import torchaudio as ta

            wav_tensor = _MODEL_STATE["obj"].generate(
                text=clean_text,
                audio_prompt_path=ref_path,
            )
            ta.save(str(out_wav), wav_tensor, sample_rate=24000)
        else:
            paths = _MODEL_STATE["paths"]
            subprocess.run(
                [
                    sys.executable,
                    paths["inference_py"],
                    "--cosyvoice-dir", paths["cosy_dir"],
                    "--base-model-dir", paths["base_model_dir"],
                    "--checkpoint", paths["checkpoint"],
                    "--reference", ref_path,
                    "--text", clean_text,
                    "--emotion", emotion or "warm",
                    "--output", str(out_wav),
                ],
                check=True,
            )

        return str(out_wav), f"OK ({backend}, {voice_preset}, {emotion})"
    except Exception as exc:
        return None, f"Sintez xatosi: {exc}"


# Pre-generate default female & male reference clips at startup (CPU only)
for _preset in VOICE_PRESETS:
    try:
        _ensure_preset_wav(_preset)
    except Exception as _e:
        print(f"[OvozLab Space] Seed reference tayyorlashda ogohlantirish ({_preset}): {_e}")

with gr.Blocks(title="OvozLab — Uzbek ZeroGPU TTS", theme=gr.themes.Soft()) as demo:
    gr.Markdown(
        "# 🎙️ OvozLab — O‘zbekcha Neural TTS (ZeroGPU)\n"
        "Qiz bola (`female_nilufar`, `female_sevara`) va o‘g‘il bola (`male_davron`, `male_umid`) ovozlari hamda klonlash."
    )
    with gr.Row():
        with gr.Column(scale=2):
            text_in = gr.Textbox(
                label="O‘zbekcha matn",
                lines=5,
                value="Assalomu alaykum! Bugun siz bilan o‘zbek tilida juda tiniq ovoz yaratishni sinab ko‘ramiz.",
            )
            voice_in = gr.Dropdown(
                label="Ovoz",
                choices=list(VOICE_PRESETS.keys()),
                value="female_nilufar",
            )
            with gr.Row():
                emotion_in = gr.Dropdown(
                    label="Hissiyot",
                    choices=["warm", "happy", "calm", "serious", "sad", "excited", "neutral"],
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
    demo.queue(max_size=12).launch()
