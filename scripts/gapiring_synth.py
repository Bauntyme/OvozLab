"""
OvozLab — Gapiring v2 CPU Synthesis Worker.

Modes:
  1) Persistent warm worker (default for server — fast, single-process, low RAM):
       python gapiring_synth.py --worker
     Commands (1 JSON per line on stdin, 1 line prefixed with "OVOZLAB_JSON:" on stdout):
       - {"id": "...", "cmd": "warm", "model": "edge"}
       - {"id": "...", "payload": {...}, "outPath": "..."}
       - {"id": "...", "cmd": "quit"}
     Exits cleanly when stdin closes or idle timer fires.

  2) 1-shot CLI (compatible with smoke tests / manual runs):
       python gapiring_synth.py <payload.json> <output.wav>
"""

import json
import os
import sys
import threading
import time
import wave
from pathlib import Path

import numpy as np

os.environ.setdefault("ORT_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

SENTINEL = "OVOZLAB_JSON:"
HESITANT_MANNERS = ("neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing")
FAST_CHUNK_FRAMES = max(3, min(128, int(os.getenv("GAPIRING_CHUNK_FRAMES", "64"))))


def _resolve_model_name(raw) -> str:
    model_name = str(raw or os.getenv("GAPIRING_MODEL", "edge")).strip().lower()
    return model_name if model_name in ("edge", "large", "nano") else "edge"


def _load_gapiring(model_name: str, threads: int, normalize):
    """
    Kesh mavjud bo'lsa HF_HUB_OFFLINE=1 bilan yuklaydi (ortiqcha HTTPS so'rov yo'q).
    Agar lokal kesh bo'sh bo'lsa (masalan, yangi mashina yoki boshqa model),
    onlayn rejimga qaytib avtomatik yuklab oladi.
    """
    from gapiring import Gapiring
    import huggingface_hub.constants as hfc

    prev_offline = hfc.HF_HUB_OFFLINE
    hf_home = os.getenv("HF_HOME", "").strip()
    try:
        if os.getenv("HF_HUB_OFFLINE", "").strip() == "1" or (
            model_name == "edge" and bool(hf_home) and Path(hf_home).exists()
        ):
            hfc.HF_HUB_OFFLINE = True
            try:
                return Gapiring(model_name, threads=threads, normalize=normalize)
            except Exception:
                hfc.HF_HUB_OFFLINE = False
                return Gapiring(model_name, threads=threads, normalize=normalize)
        return Gapiring(model_name, threads=threads, normalize=normalize)
    finally:
        if os.getenv("HF_HUB_OFFLINE", "").strip() != "1":
            hfc.HF_HUB_OFFLINE = prev_offline


def _set_normalize(tts, normalize):
    tts._normalize = normalize
    if getattr(tts, "_tts", None) is not None:
        tts._tts.normalize = normalize
        if normalize and not hasattr(tts._tts, "_prepare"):
            from gapiring import text_front

            tts._tts._prepare = text_front.prepare


def _build_kwargs(payload: dict) -> dict:
    voice = str(payload.get("voice") or "m1").strip()
    role = str(payload.get("role") or "narrator").strip()
    manner = payload.get("manner")
    serious = bool(payload.get("serious", False))
    hesitant = bool(payload.get("hesitant", False))
    pace = payload.get("pace")

    kwargs = {"voice": voice, "role": role}
    if manner:
        kwargs["manner"] = str(manner)

    # Gapiring v2 qoidasi: bir vaqtning o'zida bitta ixtiyoriy belgi (pace YOKI serious YOKI hesitant)
    if serious and role == "narrator" and manner in ("article", "news"):
        kwargs["serious"] = True
    elif hesitant and role == "assistant" and (manner or "neutral") in HESITANT_MANNERS:
        kwargs["hesitant"] = True
    elif pace in ("slow", "fast"):
        kwargs["pace"] = str(pace)
    return kwargs


def _save_fast_wav(tts, out_path: Path, text: str, kwargs: dict, pause_sec: float = 0.25) -> float:
    """
    mimi_decoder ONNX chaqiruvlarini chunk_frames=3 o'rniga 16 bilan bajaradi:
    audio sifati 100% bir xil (dstate uzluksiz saqlanadi), CPU overhead esa ancha kam!
    pause_sec drama/monolog rejimida gaplar orasiga haqiqiy kino pauzasi beradi.
    """
    inner = getattr(tts, "_tts", None)
    if tts.model == "nano" or inner is None:
        return float(tts.save(str(out_path), text, **kwargs))

    chunks = list(
        inner.speak(
            text,
            voice=kwargs["voice"],
            role=kwargs["role"],
            manner=kwargs.get("manner"),
            pause=max(0.05, min(1.5, float(pause_sec))),
            pace=kwargs.get("pace"),
            serious=bool(kwargs.get("serious", False)),
            hesitant=bool(kwargs.get("hesitant", False)),
            chunk_frames=FAST_CHUNK_FRAMES,
        )
    )
    if not chunks:
        return float(tts.save(str(out_path), text, **kwargs))

    audio = np.concatenate(chunks)
    pcm = np.clip(audio, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype("<i2")
    sr = int(tts.sample_rate)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm16.tobytes())
    return float(len(pcm16)) / float(sr)


def _synthesize_with(tts, payload: dict, out_path: Path) -> dict:
    text = str(payload.get("text", "")).strip()
    if not text:
        raise ValueError("Text is empty.")

    normalize = payload.get("normalize", "literary")
    if normalize == "" or normalize is None:
        normalize = None
    elif normalize not in ("literary", "conversational"):
        normalize = "literary"
    _set_normalize(tts, normalize)

    kwargs = _build_kwargs(payload)
    pause_sec = float(payload.get("pauseSec") or 0.25)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()
    try:
        dur = _save_fast_wav(tts, out_path, text, kwargs, pause_sec=pause_sec)
    except Exception:
        dur = float(tts.save(str(out_path), text, **kwargs))
    gen_ms = round((time.perf_counter() - t0) * 1000)
    return {
        "ok": True,
        "durationSec": round(float(dur), 3),
        "model": tts.model,
        "genMs": gen_ms,
    }


def _emit(obj: dict) -> None:
    sys.stdout.write(f"{SENTINEL}{json.dumps(obj, ensure_ascii=False)}\n")
    sys.stdout.flush()


def _prewarm_voices(tts) -> None:
    inner = getattr(tts, "_tts", None)
    if inner is None or not hasattr(inner, "voice_state"):
        return
    for v in getattr(tts, "voices", ("m1", "f1")):
        try:
            inner.voice_state(v)
        except Exception:
            pass


def _run_worker() -> int:
    threads = max(1, min(4, int(os.getenv("GAPIRING_THREADS", "1"))))
    idle_sec = max(0, int(os.getenv("GAPIRING_IDLE_SEC", "300")))
    loaded_model = None
    tts = None
    state = {"last_activity": time.monotonic()}
    lock = threading.Lock()

    if idle_sec > 0:
        def _idle_watchdog():
            while True:
                time.sleep(min(15, max(2, idle_sec // 4)))
                with lock:
                    if time.monotonic() - state["last_activity"] >= idle_sec:
                        os._exit(0)

        t = threading.Thread(target=_idle_watchdog, daemon=True)
        t.start()

    _emit({"ready": True})

    for line in sys.stdin:
        raw = line.strip()
        if not raw:
            continue
        req_id = None
        try:
            msg = json.loads(raw)
            req_id = msg.get("id")
            cmd = msg.get("cmd")
            if cmd == "quit":
                _emit({"id": req_id, "ok": True, "bye": True})
                return 0

            with lock:
                state["last_activity"] = time.monotonic()

            if cmd == "warm":
                model_name = _resolve_model_name(msg.get("model"))
                load_ms = 0
                if tts is None or loaded_model != model_name:
                    t_load = time.perf_counter()
                    tts = _load_gapiring(model_name, threads, "literary")
                    _prewarm_voices(tts)
                    loaded_model = model_name
                    load_ms = round((time.perf_counter() - t_load) * 1000)
                with lock:
                    state["last_activity"] = time.monotonic()
                _emit({"id": req_id, "ok": True, "warmed": True, "loadMs": load_ms, "model": loaded_model})
                continue

            payload = msg.get("payload") or {}
            out_path = Path(str(msg["outPath"]))
            model_name = _resolve_model_name(payload.get("model"))

            if tts is None or loaded_model != model_name:
                t_load = time.perf_counter()
                tts = _load_gapiring(model_name, threads, "literary")
                _prewarm_voices(tts)
                loaded_model = model_name
                load_ms = round((time.perf_counter() - t_load) * 1000)
                cold = True
            else:
                load_ms = 0
                cold = False

            res = _synthesize_with(tts, payload, out_path)
            res["id"] = req_id
            res["coldStart"] = cold
            res["loadMs"] = load_ms
            with lock:
                state["last_activity"] = time.monotonic()
            _emit(res)
        except Exception as exc:
            with lock:
                state["last_activity"] = time.monotonic()
            _emit({"id": req_id, "ok": False, "error": f"{type(exc).__name__}: {exc}"})

    return 0


def main() -> int:
    if len(sys.argv) >= 2 and sys.argv[1] == "--worker":
        return _run_worker()

    if len(sys.argv) < 3:
        sys.stderr.write("Usage: gapiring_synth.py <payload.json> <output.wav> | --worker\n")
        return 2

    payload_path = Path(sys.argv[1])
    out_path = Path(sys.argv[2])
    payload = json.loads(payload_path.read_text(encoding="utf-8"))

    model_name = _resolve_model_name(payload.get("model"))
    threads = max(1, min(4, int(os.getenv("GAPIRING_THREADS", "1"))))
    normalize = payload.get("normalize", "literary")
    if normalize == "" or normalize is None:
        normalize = None

    tts = _load_gapiring(model_name, threads, normalize or "literary")
    res = _synthesize_with(tts, payload, out_path)
    sys.stdout.write(json.dumps(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
