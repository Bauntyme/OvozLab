"""
OvozLab — Fast Warm Gapiring v2 HTTP Worker (FastAPI).
Designed for Hugging Face CPU Basic (2 vCPU, 16 GB RAM) or any Docker host.
Keeps the ONNX graphs + m1/f1 voice KV states permanently hot in memory.
"""

import hmac
import io
import os
import threading
import time
import wave
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

os.environ.setdefault("ORT_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

HESITANT_MANNERS = ("neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing")
MODEL_NAME = os.getenv("GAPIRING_MODEL", "edge").strip().lower()
if MODEL_NAME not in ("edge", "large", "nano"):
    MODEL_NAME = "edge"
THREADS = max(1, min(8, int(os.getenv("GAPIRING_THREADS", "2"))))
CHUNK_FRAMES = max(3, min(32, int(os.getenv("GAPIRING_CHUNK_FRAMES", "16"))))
API_SECRET = os.getenv("GAPIRING_WORKER_SECRET", "").strip()

app = FastAPI(title="OvozLab Gapiring Fast Worker", version="1.0.0")

_lock = threading.Lock()
_tts = None
_loaded_model = None
_load_ms = 0


def _verify_auth(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_SECRET:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization[7:].strip()
    if not hmac.compare_digest(token, API_SECRET):
        raise HTTPException(status_code=403, detail="Invalid token")


def _load_model(model_name: str):
    global _tts, _loaded_model, _load_ms
    if _tts is not None and _loaded_model == model_name:
        return _tts

    import huggingface_hub.constants as hfc
    from gapiring import Gapiring

    t0 = time.perf_counter()
    hf_home = os.getenv("HF_HOME", "").strip()
    prev_offline = hfc.HF_HUB_OFFLINE
    try:
        if model_name == "edge" and hf_home and Path(hf_home).exists():
            hfc.HF_HUB_OFFLINE = True
            try:
                instance = Gapiring(model_name, threads=THREADS, normalize="literary")
            except Exception:
                hfc.HF_HUB_OFFLINE = False
                instance = Gapiring(model_name, threads=THREADS, normalize="literary")
        else:
            instance = Gapiring(model_name, threads=THREADS, normalize="literary")
    finally:
        hfc.HF_HUB_OFFLINE = prev_offline

    # Pre-warm KV states for m1 and f1 so first click is instant
    inner = getattr(instance, "_tts", None)
    if inner is not None and hasattr(inner, "voice_state"):
        for v in getattr(instance, "voices", ("m1", "f1")):
            try:
                inner.voice_state(v)
            except Exception:
                pass

    _tts = instance
    _loaded_model = model_name
    _load_ms = round((time.perf_counter() - t0) * 1000)
    return _tts


class SynthesizeBody(BaseModel):
    text: str = Field(min_length=1, max_length=25000)
    voice: str = "m1"
    model: Optional[str] = None
    role: str = "narrator"
    manner: Optional[str] = None
    serious: bool = False
    hesitant: bool = False
    pace: Optional[str] = None
    pauseSec: float = 0.25
    normalize: Optional[str] = "literary"


@app.on_event("startup")
def _startup_warm():
    # Preload default model at boot so even the very first user request is fast!
    threading.Thread(target=lambda: _ensure_warm(MODEL_NAME), daemon=True).start()


def _ensure_warm(model_name: str) -> None:
    with _lock:
        _load_model(model_name)


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "ovozlab-gapiring-worker",
        "loaded": _tts is not None,
        "model": _loaded_model or MODEL_NAME,
        "threads": THREADS,
        "chunkFrames": CHUNK_FRAMES,
        "loadMs": _load_ms,
        "authRequired": bool(API_SECRET),
    }


@app.post("/warm", dependencies=[Depends(_verify_auth)])
def warm():
    with _lock:
        _load_model(MODEL_NAME)
        return {"ok": True, "model": _loaded_model, "loadMs": _load_ms}


@app.post("/synthesize", dependencies=[Depends(_verify_auth)])
def synthesize(body: SynthesizeBody):
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is empty")

    # Space-configured GAPIRING_MODEL wins if set to large so users get upgrade automatically
    model_name = MODEL_NAME if MODEL_NAME == "large" else (body.model or MODEL_NAME).strip().lower()
    if model_name not in ("edge", "large", "nano"):
        model_name = MODEL_NAME

    norm = body.normalize if body.normalize in ("literary", "conversational", None) else "literary"
    kwargs = {"voice": body.voice or "m1", "role": body.role or "narrator"}
    if body.manner:
        kwargs["manner"] = body.manner
    if body.serious and kwargs["role"] == "narrator" and kwargs.get("manner") in ("article", "news"):
        kwargs["serious"] = True
    elif body.hesitant and kwargs["role"] == "assistant" and kwargs.get("manner", "neutral") in HESITANT_MANNERS:
        kwargs["hesitant"] = True
    elif body.pace in ("slow", "fast"):
        kwargs["pace"] = body.pace

    pause_sec = max(0.05, min(1.5, float(body.pauseSec or 0.25)))

    with _lock:
        tts = _load_model(model_name)
        tts._normalize = norm
        inner = getattr(tts, "_tts", None)
        if inner is not None:
            inner.normalize = norm
            if norm and not hasattr(inner, "_prepare"):
                from gapiring import text_front

                inner._prepare = text_front.prepare

        t0 = time.perf_counter()
        if tts.model != "nano" and inner is not None:
            chunks = list(
                inner.speak(
                    text,
                    voice=kwargs["voice"],
                    role=kwargs["role"],
                    manner=kwargs.get("manner"),
                    pause=pause_sec,
                    pace=kwargs.get("pace"),
                    serious=bool(kwargs.get("serious", False)),
                    hesitant=bool(kwargs.get("hesitant", False)),
                    chunk_frames=CHUNK_FRAMES,
                )
            )
            audio = np.concatenate(chunks)
            pcm16 = (np.clip(audio, -1.0, 1.0) * 32767.0).astype("<i2")
            sr = int(tts.sample_rate)
            buf = io.BytesIO()
            with wave.open(buf, "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm16.tobytes())
            wav_bytes = buf.getvalue()
            dur = float(len(pcm16)) / float(sr)
        else:
            import tempfile

            with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
                dur = float(tts.save(tmp.name, text, **kwargs))
                wav_bytes = Path(tmp.name).read_bytes()
        gen_ms = round((time.perf_counter() - t0) * 1000)

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-Gen-Ms": str(gen_ms),
            "X-Duration-Sec": str(round(dur, 3)),
            "X-Model": model_name,
        },
    )
