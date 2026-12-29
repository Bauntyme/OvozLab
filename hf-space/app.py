"""
OvozLab — Hugging Face ZeroGPU Space (100% Cloud, dinamik GPU duration)
Qo'llab-quvvatlaydi:
  - navoiy     : aisha-org/navoiy-tts (Apache-2.0, ungated, hissiyot + zero-shot klonlash)
  - sayro      : uzlm/sayro-tts-1.7B (gated, HF_TOKEN kerak)
  - chatterbox : abbos2332/uzbek-tts (gated, HF_TOKEN kerak)

MUHIM:
  1) Model yuklash/clone @spaces.GPU tashqarisida (CPU'da) qilinadi — 0 GPU-soniya sarflaydi!
  2) edge-tts reference yaratish alohida thread'da ishlaydi — Gradio asyncio event loop buzilmaydi!
  3) ZeroGPU duration matn uzunligiga qarab dinamik hisoblanadi.
"""

import asyncio
import concurrent.futures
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

# Qiz bola va o'g'il bola ovoz profillari (0Hz pitch — metallik/robotik ohangsiz!)
VOICE_PRESETS = {
    "female_nilufar": {
        "label": "Nilufar — Qiz bola / Ayol (iliq)",
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+0%",
        "edge_pitch": "+0Hz",
        "seed_text": "Assalomu alaykum! Bugun siz bilan juda muhim va foydali mavzuni iliq suhbat shaklida ko'rib chiqamiz.",
    },
    "female_sevara": {
        "label": "Sevara — Yosh qiz bola (quvnoq)",
        "edge_voice": "uz-UZ-MadinaNeural",
        "edge_rate": "+3%",
        "edge_pitch": "+0Hz",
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

_MODEL_STATE = {"prepared": False, "backend": MODEL_BACKEND, "paths": {}, "obj": None}


def calc_gpu_duration(text: str, ref_path: str, emotion: str, speed: float) -> int:
    """ZeroGPU kvotasini tejash uchun dinamik duration (soniya)."""
    length = len((text or "").strip())
    return max(15, min(60, 12 + int(length / 28)))


def _run_edge_tts_isolated(text: str, voice: str, rate: str, pitch: str, mp3_path: str):
    """Alohida thread'da asyncio.run() — main thread Gradio event loop'iga tegmaydi!"""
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
        meta["seed_text"],
        meta["edge_voice"],
        meta["edge_rate"],
        meta["edge_pitch"],
        str(mp3_path),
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


def _check_secret(candidate: str) -> bool:
    if not API_SECRET:
        return True
    return hmac.compare_digest(API_SECRET, (candidate or "").strip())


def _prepare_files_on_cpu():
    """Og'ir git clone / snapshot_download / pip install CPU'da (0 GPU-soniya!)."""
    if _MODEL_STATE["prepared"]:
        return

    if MODEL_BACKEND == "sayro":
        _MODEL_STATE["prepared"] = True
        _MODEL_STATE["backend"] = "sayro"
        return

    if MODEL_BACKEND == "chatterbox":
        _MODEL_STATE["prepared"] = True
        _MODEL_STATE["backend"] = "chatterbox"
        return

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
        req_cosy = cosy_dir / "requirements.txt"
        if req_cosy.exists():
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_cosy)], check=True)

    if not navoiy_dir.exists():
        snapshot_download(
            repo_id="aisha-org/navoiy-tts",
            local_dir=str(navoiy_dir),
            token=HF_TOKEN,
        )
        req_nav = navoiy_dir / "requirements.txt"
        if req_nav.exists():
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_nav)], check=True)

    if not base_model_dir.exists():
        snapshot_download(
            repo_id="FunAudioLLM/CosyVoice2-0.5B",
            revision="eec1ae6c79877dbd9379285cf8789c9e0879293d",
            local_dir=str(base_model_dir),
            token=HF_TOKEN,
        )

    _MODEL_STATE["prepared"] = True
    _MODEL_STATE["backend"] = "navoiy"
    _MODEL_STATE["paths"] = {
        "cosy_dir": str(cosy_dir),
        "base_model_dir": str(base_model_dir),
        "checkpoint": str(navoiy_dir / "emotion_600h_joint.pt"),
        "inference_py": str(navoiy_dir / "inference.py"),
    }


@spaces.GPU(duration=calc_gpu_duration)
def _run_gpu_inference(text: str, ref_path: str, emotion: str, speed: float) -> str:
    out_wav = OUT_DIR / f"ovoz_{uuid.uuid4().hex}.wav"
    backend = _MODEL_STATE["backend"]

    if backend == "sayro":
        import torch
        from qwen_tts.inference.qwen3_tts_model import Qwen3TTSModel

        if _MODEL_STATE["obj"] is None:
            _MODEL_STATE["obj"] = Qwen3TTSModel.from_pretrained(
                "uzlm/sayro-tts-1.7B",
                device_map="cuda:0",
                torch_dtype=torch.float16,
                token=HF_TOKEN,
            )
        audio_arr, sr = _MODEL_STATE["obj"].generate(
            text=text,
            language="uz",
            style=emotion or "neutral",
        )
        sf.write(str(out_wav), audio_arr, sr)
        return str(out_wav)

    if backend == "chatterbox":
        import torchaudio as ta
        from chatterbox.tts import ChatterboxTTS

        if _MODEL_STATE["obj"] is None:
            _MODEL_STATE["obj"] = ChatterboxTTS.from_pretrained(device="cuda")
        wav_tensor = _MODEL_STATE["obj"].generate(text=text, audio_prompt_path=ref_path)
        ta.save(str(out_wav), wav_tensor, sample_rate=24000)
        return str(out_wav)

    paths = _MODEL_STATE["paths"]
    subprocess.run(
        [
            sys.executable,
            paths["inference_py"],
            "--cosyvoice-dir", paths["cosy_dir"],
            "--base-model-dir", paths["base_model_dir"],
            "--checkpoint", paths["checkpoint"],
            "--reference", ref_path,
            "--text", text,
            "--emotion", emotion or "warm",
            "--output", str(out_wav),
        ],
        check=True,
    )
    return str(out_wav)


def synthesize(
    text: str,
    voice_preset: str = "female_nilufar",
    emotion: str = "warm",
    speed: float = 1.0,
    reference_audio: Optional[str] = None,
    secret_key: str = "",
):
    # Secret va matn tekshiruvi GPU'dan OLDIN (0 GPU-soniya!)
    if not _check_secret(secret_key):
        return None, "Ruxsat yo'q: HF_SPACE_API_SECRET noto'g'ri."

    clean_text = (text or "").strip()
    if not clean_text:
        return None, "Matn bo'sh."

    try:
        # Model fayllari CPU'da tayyorlanadi (0 GPU-soniya!)
        _prepare_files_on_cpu()
        ref_path = reference_audio if reference_audio else _ensure_preset_wav(voice_preset)
        out_wav = _run_gpu_inference(clean_text, ref_path, emotion or "warm", float(speed or 1.0))
        return out_wav, f"OK ({_MODEL_STATE['backend']}, {voice_preset}, {emotion})"
    except Exception as exc:
        return None, f"Sintez xatosi: {exc}"


# Main thread'da seed reference tayyorlash (isolated thread orqali Gradio loop buzilmaydi!)
for _preset in VOICE_PRESETS:
    try:
        _ensure_preset_wav(_preset)
    except Exception as _e:
        print(f"[OvozLab Space] Seed reference ogohlantirish ({_preset}): {_e}")

# Yangi toza event loop kafolati
try:
    asyncio.get_event_loop()
except RuntimeError:
    asyncio.set_event_loop(asyncio.new_event_loop())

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
    demo.queue(max_size=12).launch(ssr_mode=False)
