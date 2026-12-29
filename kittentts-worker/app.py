"""
OvozLab — KittenTTS 2 GPU Server (Alohida katalog: EN, RU, TR, AR, FR, IT, NL)
Tillar filtri: hi/in, id, pt, pl, ko, ja, zh, de, es chiqarib tashlangan.
API contract (/synthesize) OvozLab @gradio/client bilan 100% mos.

Ishga tushirish (Colab / Lightning T4):
  bash kittentts-worker/setup.sh
  KITTENTTS_API_SECRET=<parol> GRADIO_SHARE=1 python3 kittentts-worker/app.py
"""

import hmac
import os
import tempfile
import traceback
import uuid
from pathlib import Path
from typing import Optional

import gradio as gr
import numpy as np
import soundfile as sf

API_SECRET = (os.getenv("KITTENTTS_API_SECRET") or os.getenv("HF_SPACE_API_SECRET") or "").strip()
GRADIO_SHARE = os.getenv("GRADIO_SHARE", "1").strip() in ("1", "true", "yes")
PORT = int(os.getenv("PORT", "7861"))
WEIGHTS = os.getenv("KITTENTTS_WEIGHTS", "packed").strip() or "packed"
DECODER = os.getenv("KITTENTTS_DECODER", "default").strip() or "default"

OUT_DIR = Path(tempfile.gettempdir()) / "ovozlab_kittentts_outputs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_LANGS = ("en", "ru", "tr", "ar", "fr", "it", "nl")
EXCLUDED_PREFIXES = (
    "Chinese",
    "German",
    "Hindi",
    "Indonesian",
    "Japanese",
    "Korean",
    "Polish",
    "Portuguese",
    "Spanish",
)

print(f"[OvozLab KittenTTS] KittenML/kitten-tts-2 yuklanmoqda (weights={WEIGHTS}, decoder={DECODER})...")
from kittenml import KittenTTS

MODEL = KittenTTS("KittenML/kitten-tts-2", weights=WEIGHTS, decoder=DECODER)
SAMPLE_RATE = int(getattr(MODEL, "sample_rate", 24000))
AVAILABLE_VOICES = sorted(
    v for v in getattr(MODEL, "available_voices", []) if not v.startswith(EXCLUDED_PREFIXES)
)
print(f"[OvozLab KittenTTS] TAYYOR! {len(AVAILABLE_VOICES)} ta ovoz ({', '.join(ALLOWED_LANGS)}), sr={SAMPLE_RATE}Hz")


def _infer_is_english(voice: str, lang: str) -> bool:
    code = (lang or "").strip().lower()
    if code in ALLOWED_LANGS:
        return code == "en"
    return not voice.startswith(("Arabic", "Dutch", "French", "Italian", "Russian", "Turkish"))


def synthesize(
    text: str,
    voice: str = "Bella",
    language: str = "en",
    emotion: str = "",
    reference_audio: Optional[str] = None,
    secret_key: str = "",
):
    if API_SECRET and not hmac.compare_digest(API_SECRET, (secret_key or "").strip()):
        return None, "Ruxsat yo'q: KITTENTTS_API_SECRET noto'g'ri."

    clean_text = (text or "").strip()
    if not clean_text:
        return None, "Matn bo'sh."

    lang = (language or "en").strip().lower()
    if lang not in ALLOWED_LANGS:
        return None, f"Bu til o'chirilgan: {lang}. Ruxsat etilgan: {', '.join(ALLOWED_LANGS)}"

    emo_tag = (emotion or "").strip().lower()
    if emo_tag and emo_tag not in ("neutral", "none") and not clean_text.startswith("["):
        allowed_emos = {
            "angry", "contemplative", "excited", "joyful", "mundane",
            "nervous", "sad", "stern", "surprised", "tender",
        }
        if emo_tag in allowed_emos:
            clean_text = f"[{emo_tag}] {clean_text}"

    try:
        use_norm = _infer_is_english(voice, lang)
        kwargs = {
            "normalize": use_norm,
            "preset": "expressive" if emo_tag else "stable",
        }
        if reference_audio:
            kwargs["reference"] = str(Path(reference_audio).resolve())
        else:
            selected = voice if voice in AVAILABLE_VOICES else (AVAILABLE_VOICES[0] if AVAILABLE_VOICES else "Bella")
            kwargs["voice"] = selected

        audio = MODEL.generate(clean_text, **kwargs)
        arr = np.asarray(audio, dtype=np.float32).squeeze()
        out_wav = OUT_DIR / f"kt_{uuid.uuid4().hex}.wav"
        sf.write(str(out_wav), arr, SAMPLE_RATE)
        dur = len(arr) / SAMPLE_RATE if SAMPLE_RATE else 0.0
        used_label = "custom_clone" if reference_audio else kwargs.get("voice", voice)
        return str(out_wav), f"OK (kitten-tts-2, {used_label}, {lang}, {dur:.1f}s)"
    except Exception as exc:
        traceback.print_exc()
        return None, f"KittenTTS xatosi: {type(exc).__name__}: {exc}"


with gr.Blocks(title="OvozLab — KittenTTS 2 (Ko'p tilli)", theme=gr.themes.Base()) as demo:
    gr.Markdown(
        "# OvozLab — KittenTTS 2 Server\n"
        "Ruxsat etilgan tillar: `en`, `ru`, `tr`, `ar`, `fr`, `it`, `nl` "
        "(`hi/in`, `id`, `pt`, `pl`, `ko`, `ja`, `zh`, `de`, `es` chiqarib tashlangan)."
    )
    with gr.Row():
        with gr.Column(scale=2):
            text_in = gr.Textbox(
                label="Matn",
                lines=4,
                value="Hello! Welcome to OvozLab powered by KittenTTS 2.",
            )
            with gr.Row():
                voice_in = gr.Dropdown(
                    label="Ovoz",
                    choices=AVAILABLE_VOICES or ["Bella", "Russian", "TurkishNewsAnchor", "Arabic", "French", "Italian", "DutchWeatherPresenter"],
                    value="Bella" if "Bella" in AVAILABLE_VOICES else (AVAILABLE_VOICES[0] if AVAILABLE_VOICES else "Bella"),
                )
                lang_in = gr.Dropdown(label="Til", choices=list(ALLOWED_LANGS), value="en")
                emo_in = gr.Dropdown(
                    label="Hissiyot (ixtiyoriy)",
                    choices=["", "joyful", "excited", "tender", "contemplative", "calm", "sad", "angry", "stern", "nervous", "surprised", "mundane"],
                    value="",
                )
            ref_in = gr.Audio(label="Klonlash uchun namuna (5–30s, ixtiyoriy)", type="filepath")
            secret_in = gr.Textbox(label="API Secret", type="password", value="")
            btn = gr.Button("Audio yaratish", variant="primary")
        with gr.Column(scale=1):
            audio_out = gr.Audio(label="Natija", type="filepath")
            status_out = gr.Textbox(label="Holat")

    btn.click(
        fn=synthesize,
        inputs=[text_in, voice_in, lang_in, emo_in, ref_in, secret_in],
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
