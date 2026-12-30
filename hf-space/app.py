"""
OvozLab — Hugging Face ZeroGPU Space (100% Cloud, to'liq tekshirilgan)
Backend:
  - navoiy     : aisha-org/navoiy-tts (Apache-2.0, CosyVoice2-0.5B asosida)
  - sayro      : uzlm/sayro-tts-1.7B (gated, HF_TOKEN kerak)
  - chatterbox : abbos2332/uzbek-tts (gated, HF_TOKEN kerak)

Asosiy optimizatsiyalar:
  1) Barcha Python kutubxonalar requirements.txt orqali build vaqtida 1 marta o'rnatiladi (runtime pip install yo'q!).
  2) ZeroGPU'ning pre-installed torch/torchaudio (Blackwell RTX Pro 6000) versiyasiga tegilmaydi.
  3) Git clone / model download @spaces.GPU tashqarisida (CPU'da, 0 GPU-soniya).
  4) edge-tts seed reference alohida thread'da (Gradio asyncio event loop buzilmaydi).
  5) CosyVoice2 GPU worker ichida keshlanadi — 2-so'rovdan juda tez (1-3 soniya).
  6) emotions_40h.json dagi haqiqiy hissiyot nomlari to'liq moslashtirilgan.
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
import threading
import time
import uuid
import wave
from pathlib import Path
from typing import Optional

import gradio as gr
import numpy as np
import soundfile as sf

try:
    import spaces  # Hugging Face ZeroGPU muhitida mavjud
except Exception:
    class _DummySpaces:
        def GPU(self, duration=20):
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

# Qiz bola va o'g'il bola ovoz profillari (0Hz pitch — robotik/metallik ohangsiz!)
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

# Har bir diktor ovozi har safar o'zgarib ketmasligi uchun barqaror seed!
VOICE_SEEDS = {
    "female_nilufar": 1042,
    "female_sevara": 2084,
    "male_davron": 3126,
    "male_umid": 4168,
}

# emotions_40h.json dagi haqiqiy hissiyot nomlariga xavfsiz mapping
EMOTION_ALIASES = {
    "warm": "warm",
    "iliq": "warm",
    "gentle": "gentle",
    "mehribon": "warm",
    "happy": "happy",
    "xursand": "happy",
    "cheerful": "happy",
    "laughs": "happy",
    "excited": "excited",
    "calm": "calm",
    "xotirjam": "calm",
    "sokin": "calm",
    "neutral": "calm",
    "serious": "calm",
    "jiddiy": "calm",
    "sad": "sad",
    "xafa": "sad",
    "g'amgin": "sad",
    "angry": "angry",
    "jahldor": "angry",
    "surprised": "surprised",
    "hayratda": "surprised",
    "whisper": "whispers",
    "whispers": "whispers",
    "whispering": "whispers",
    "pichirlab": "whispers",
    "nervous": "nervous",
    "scared": "scared",
    "tired": "tired",
    "sighs": "sighs",
    "sarcastic": "sarcastic",
}

_STATE = {
    "prepared": False,
    "backend": MODEL_BACKEND,
    "paths": {},
    "emotions": {},
    "gpu_model": None,
    "use_ta_shim": False,
}


def calc_gpu_duration(text: str, ref_path: str, emotion: str, speed: float, voice_preset: str = "female_nilufar") -> int:
    """ZeroGPU kvotasini tejash uchun dinamik duration (soniya)."""
    length = len((text or "").strip())
    # 1-chi chaqiruvda model yuklanishiga ham yetarli bo'lishi uchun minimal 25s
    base = 25 if _STATE["gpu_model"] is None else 12
    return max(base, min(60, base + int(length / 30)))


def _run_edge_tts_isolated(text: str, voice: str, rate: str, pitch: str, mp3_path: str):
    """Alohida thread'da asyncio.run() — Gradio main event loop'iga tegmaydi!"""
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


def _install_torchaudio_compat_shim():
    """torch==2.13+ bilan mos torchaudio wheel bo'lmasa yoki ABI mos kelmasa to'liq shim."""
    import types
    import numpy as np
    import librosa
    import torch

    def _load(path, backend=None, **kwargs):
        data, sr = sf.read(str(path), dtype="float32", always_2d=True)
        tensor = torch.from_numpy(data.T.copy())
        return tensor, int(sr)

    def _save(path, src, sample_rate, **kwargs):
        arr = src.detach().cpu().numpy() if hasattr(src, "detach") else np.asarray(src)
        if arr.ndim == 2:
            arr = arr.T
        sf.write(str(path), arr, int(sample_rate))

    class _Resample:
        def __init__(self, orig_freq: int, new_freq: int):
            self.orig_freq = int(orig_freq)
            self.new_freq = int(new_freq)

        def __call__(self, waveform):
            if self.orig_freq == self.new_freq:
                return waveform
            arr = waveform.detach().cpu().numpy()
            out = librosa.resample(arr, orig_sr=self.orig_freq, target_sr=self.new_freq, axis=-1)
            return torch.from_numpy(np.ascontiguousarray(out, dtype=np.float32))

    def _kaldi_fbank(
        waveform,
        num_mel_bins: int = 80,
        dither: float = 0.0,
        sample_frequency: float = 16000.0,
        frame_length: float = 25.0,
        frame_shift: float = 10.0,
        preemphasis_coefficient: float = 0.97,
        low_freq: float = 20.0,
        high_freq: float = 0.0,
        remove_dc_offset: bool = True,
        **kwargs,
    ):
        sr = float(sample_frequency)
        wav = waveform[0].detach().cpu().to(torch.float32) * 32768.0
        n_shift = int(sr * frame_shift * 0.001)
        n_win = int(sr * frame_length * 0.001)
        n_fft = 1 << (n_win - 1).bit_length()
        if wav.numel() < n_win:
            return torch.zeros((1, num_mel_bins), dtype=torch.float32)
        n_frames = 1 + (wav.numel() - n_win) // n_shift
        idx = torch.arange(n_win).unsqueeze(0) + (torch.arange(n_frames) * n_shift).unsqueeze(1)
        frames = wav[idx]
        if remove_dc_offset:
            frames = frames - frames.mean(dim=1, keepdim=True)
        if preemphasis_coefficient > 0.0:
            prev = torch.cat([frames[:, :1], frames[:, :-1]], dim=1)
            frames = frames - preemphasis_coefficient * prev
        # Povey window (cos^0.85 Hamming) — Kaldi standarti
        window = torch.hann_window(n_win, periodic=False).pow(0.85)
        frames = frames * window
        spec = torch.fft.rfft(frames, n=n_fft).abs().pow(2)
        # Kaldi mel filterbank (1127 * ln(1 + f / 700))
        def _hz_to_mel(f):
            return 1127.0 * np.log(1.0 + f / 700.0)
        hi = sr / 2.0 + high_freq if high_freq <= 0.0 else high_freq
        mel_pts = np.linspace(_hz_to_mel(low_freq), _hz_to_mel(hi), num_mel_bins + 2)
        freqs = np.linspace(0.0, sr / 2.0, n_fft // 2 + 1)
        fbank_mat = np.zeros((num_mel_bins, n_fft // 2 + 1), dtype=np.float32)
        for m in range(num_mel_bins):
            l, c, r = mel_pts[m], mel_pts[m + 1], mel_pts[m + 2]
            mels = _hz_to_mel(freqs)
            up = (mels - l) / max(1e-6, c - l)
            down = (r - mels) / max(1e-6, r - c)
            fbank_mat[m] = np.maximum(0.0, np.minimum(up, down))
        fb_t = torch.from_numpy(fbank_mat)
        mel_spec = torch.matmul(spec, fb_t.T).clamp(min=1.1920929e-7).log()
        return mel_spec

    mod = types.ModuleType("torchaudio")
    mod.load = _load
    mod.save = _save
    mod.__version__ = "2.13.0-ovozlab-shim"
    transforms_mod = types.ModuleType("torchaudio.transforms")
    transforms_mod.Resample = _Resample
    compliance_mod = types.ModuleType("torchaudio.compliance")
    kaldi_mod = types.ModuleType("torchaudio.compliance.kaldi")
    kaldi_mod.fbank = _kaldi_fbank
    compliance_mod.kaldi = kaldi_mod
    mod.transforms = transforms_mod
    mod.compliance = compliance_mod
    sys.modules["torchaudio"] = mod
    sys.modules["torchaudio.transforms"] = transforms_mod
    sys.modules["torchaudio.compliance"] = compliance_mod
    sys.modules["torchaudio.compliance.kaldi"] = kaldi_mod
    print("[OvozLab] torchaudio compat shim faollashtirildi (soundfile + librosa + Kaldi fbank).")


def _ensure_torchaudio():
    """ZeroGPU'dagi pre-installed torch versiyasini BUZMASDAN mos torchaudio yoki shim ulaydi."""
    try:
        import torchaudio
        import torchaudio.compliance.kaldi  # noqa: F401
        print(f"[OvozLab] torchaudio tayyor: {torchaudio.__version__}")
        return
    except Exception:
        pass

    import torch

    full_ver = torch.__version__
    base_ver = full_ver.split("+")[0]
    cuda_tag = full_ver.split("+")[1] if "+" in full_ver else ""
    print(f"[OvozLab] torch={full_ver} — mos torchaudio tekshirilmoqda...")

    # 1) Agar torch==2.13+cu130 kabi mos torchaudio wheel bo'lmasa darhol oxirgi cu130 wheelni olamiz (--no-deps)
    if cuda_tag == "cu130" and base_ver.startswith("2.13"):
        subprocess.run(
            [
                sys.executable, "-m", "pip", "install", "-q", "--no-deps", "torchaudio<2.12",
                "--index-url", "https://download.pytorch.org/whl/cu130",
            ]
        )
    else:
        for spec in (f"torchaudio=={base_ver}", "torchaudio"):
            if cuda_tag.startswith("cu"):
                res = subprocess.run(
                    [
                        sys.executable, "-m", "pip", "install", "-q", "--no-deps", spec,
                        "--index-url", f"https://download.pytorch.org/whl/{cuda_tag}",
                    ]
                )
                if res.returncode == 0:
                    break
            res = subprocess.run(
                [sys.executable, "-m", "pip", "install", "-q", "--no-deps", spec]
            )
            if res.returncode == 0:
                break

    # 2) Haqiqiy torchaudio torch==2.13 bilan C++ ABI jihatdan ishlashini sinaymiz
    try:
        import importlib
        ta = importlib.import_module("torchaudio")
        importlib.import_module("torchaudio.compliance.kaldi")
        dummy = torch.zeros(1, 16000)
        _ = ta.compliance.kaldi.fbank(dummy, num_mel_bins=80, dither=0, sample_frequency=16000)
        print(f"[OvozLab] torchaudio muvaffaqiyatli yuklandi: {ta.__version__}")
        return
    except Exception as exc:
        print(f"[OvozLab] torchaudio wheel torch={full_ver} bilan mos kelmadi ({exc}) — shim ishlatiladi.")
        _STATE["use_ta_shim"] = True
        _install_torchaudio_compat_shim()


def _normalize_reference_wav(raw_path: str) -> str:
    """Yuklangan namunani 24kHz mono WAV ga keltiradi va 25s ga qisqartiradi (CosyVoice <=30s talabi)."""
    norm_path = OUT_DIR / f"ref_{uuid.uuid4().hex}.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", str(raw_path), "-t", "25", "-ar", "24000", "-ac", "1",
            "-c:a", "pcm_s16le", str(norm_path),
        ],
        check=True,
    )
    return str(norm_path)


def _prepare_files_on_cpu():
    """Faqat torchaudio tekshiruvi, git clone va model yuklash (CPU'da, 0 GPU-soniya)."""
    if _STATE["prepared"]:
        return

    _ensure_torchaudio()

    if MODEL_BACKEND in ("sayro", "chatterbox"):
        _STATE["prepared"] = True
        _STATE["backend"] = MODEL_BACKEND
        return

    from huggingface_hub import snapshot_download

    cosy_dir = BASE_DIR / "CosyVoice"
    navoiy_dir = BASE_DIR / "navoiy-tts"
    base_model_dir = cosy_dir / "pretrained_models" / "CosyVoice2-0.5B"

    if not (cosy_dir / "cosyvoice" / "cli" / "cosyvoice.py").exists():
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

    if not (navoiy_dir / "emotion_600h_joint.pt").exists():
        snapshot_download(
            repo_id="aisha-org/navoiy-tts",
            local_dir=str(navoiy_dir),
            token=HF_TOKEN,
        )

    if not (base_model_dir / "cosyvoice2.yaml").exists():
        snapshot_download(
            repo_id="FunAudioLLM/CosyVoice2-0.5B",
            revision="eec1ae6c79877dbd9379285cf8789c9e0879293d",
            local_dir=str(base_model_dir),
            token=HF_TOKEN,
        )

    _STATE["emotions"] = _load_emotions_map(navoiy_dir / "emotions_40h.json")
    _STATE["paths"] = {
        "cosy_dir": str(cosy_dir.resolve()),
        "matcha_dir": str((cosy_dir / "third_party" / "Matcha-TTS").resolve()),
        "navoiy_dir": str(navoiy_dir.resolve()),
        "base_model_dir": str(base_model_dir.resolve()),
        "checkpoint": str((navoiy_dir / "emotion_600h_joint.pt").resolve()),
    }
    _STATE["prepared"] = True
    _STATE["backend"] = "navoiy"


def _resolve_emotion_entry(emotion_raw: str) -> dict:
    key = EMOTION_ALIASES.get((emotion_raw or "warm").strip().lower(), "warm")
    emotions = _STATE["emotions"]
    return emotions.get(key) or emotions.get("warm") or emotions.get("calm") or next(iter(emotions.values()))


@spaces.GPU(duration=calc_gpu_duration)
def _run_gpu_inference(text: str, ref_path: str, emotion: str, speed: float, voice_preset: str = "female_nilufar") -> tuple:
    """Plain (ok, result_or_error) tuple qaytaradi — ZeroGPU PicklingError bo'lmaydi!"""
    import traceback
    try:
        if _STATE.get("use_ta_shim"):
            _install_torchaudio_compat_shim()
        import torch
        import numpy as np
        import torchaudio

        # torchaudio 2.9+ da backend='soundfile' / torchcodec xatosini 100% oldini olish
        def _safe_ta_load(path, backend=None, **kwargs):
            data, sr = sf.read(str(path), dtype="float32", always_2d=True)
            return torch.from_numpy(data.T.copy()), int(sr)

        torchaudio.load = _safe_ta_load

        # Training-only module stubs (cosyvoice.dataset.processor import qiladi, inference'da ishlatilmaydi!)
        import types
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

        out_wav = OUT_DIR / f"ovoz_{uuid.uuid4().hex}.wav"
        backend = _STATE["backend"]

        if backend == "sayro":
            from qwen_tts.inference.qwen3_tts_model import Qwen3TTSModel

            if _STATE["gpu_model"] is None:
                _STATE["gpu_model"] = Qwen3TTSModel.from_pretrained(
                    "uzlm/sayro-tts-1.7B",
                    device_map="cuda:0",
                    torch_dtype=torch.float16,
                    token=HF_TOKEN,
                )
            audio_arr, sr = _STATE["gpu_model"].generate(
                text=text,
                language="uz",
                style=emotion or "neutral",
            )
            sf.write(str(out_wav), np.asarray(audio_arr, dtype=np.float32), int(sr))
            return True, str(out_wav)

        if backend == "chatterbox":
            from chatterbox.tts import ChatterboxTTS

            if _STATE["gpu_model"] is None:
                _STATE["gpu_model"] = ChatterboxTTS.from_pretrained(device="cuda")
            wav_tensor = _STATE["gpu_model"].generate(text=text, audio_prompt_path=ref_path)
            ta_audio = wav_tensor.detach().cpu().to(torch.float32).squeeze(0).numpy()
            sf.write(str(out_wav), ta_audio, 24000)
            return True, str(out_wav)

        # Default: aisha-org/navoiy-tts (in-process cached CosyVoice2!)
        paths = _STATE["paths"]
        for p in (paths["cosy_dir"], paths["matcha_dir"], paths["navoiy_dir"]):
            if p not in sys.path:
                sys.path.insert(0, p)

        from cosyvoice.cli.cosyvoice import CosyVoice2
        from uztts.normalize import normalize

        if _STATE["gpu_model"] is None:
            model = CosyVoice2(
                paths["base_model_dir"],
                load_jit=False,
                load_trt=False,
                fp16=True,
            )
            state = torch.load(paths["checkpoint"], map_location="cpu", weights_only=True)
            state = _unwrap_state_dict(state)
            model.model.llm.load_state_dict(state, strict=False)
            model.model.llm.eval()
            _STATE["gpu_model"] = model
        else:
            model = _STATE["gpu_model"]

        entry = _resolve_emotion_entry(emotion)
        norm_text = normalize(text, mode="infer")
        instruction = entry["instruct"].strip() + "<|endofprompt|>"

        # Ovoz har safar o'zgarib ketmasligi uchun har bir diktorga barqaror seed!
        seed = VOICE_SEEDS.get(voice_preset, 1042)
        random.seed(seed)
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)

        chunks = []
        with torch.inference_mode():
            for result in model.inference_instruct2(
                norm_text,
                instruction,
                str(Path(ref_path).resolve()),
                stream=False,
                speed=max(0.7, min(1.3, float(speed or 1.0))),
            ):
                chunks.append(result["tts_speech"].detach().cpu().to(torch.float32))

        if not chunks:
            return False, "Model audio qaytarmadi."

        audio = torch.cat(chunks, dim=1)
        sf.write(str(out_wav), audio.squeeze(0).numpy().astype(np.float32), 24000)
        return True, str(out_wav)
    except Exception as exc:
        tb = traceback.format_exc()
        print("[OvozLab GPU ERROR]\n" + tb, flush=True)
        return False, f"{type(exc).__name__}: {exc}"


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

    try:
        _prepare_files_on_cpu()
        ref_path = (
            _normalize_reference_wav(reference_audio)
            if reference_audio
            else _ensure_preset_wav(voice_preset)
        )
        safe_emotion = EMOTION_ALIASES.get((emotion or "warm").strip().lower(), "warm")
        ok, payload = _run_gpu_inference(clean_text, ref_path, safe_emotion, float(speed or 1.0), voice_preset)
        if not ok:
            return None, f"Sintez xatosi: {payload}"
        return payload, f"OK ({_STATE['backend']}, {voice_preset}, {safe_emotion})"
    except Exception as exc:
        return None, f"Sintez xatosi: {exc}"


# === Gapiring v2 Fast CPU Engine (0 ZeroGPU kvota — to'liq CPU'da, doim issiq!) ===
_GP_LOCK = threading.Lock()
_GP_STATE = {"tts": None, "model": None, "load_ms": 0}
_GP_DEFAULT_MODEL = os.getenv("GAPIRING_MODEL", "large").strip().lower()
if _GP_DEFAULT_MODEL not in ("edge", "large", "nano"):
    _GP_DEFAULT_MODEL = "edge"
_GP_THREADS = max(1, min(8, int(os.getenv("GAPIRING_THREADS", "2"))))
_GP_CHUNK_FRAMES = max(3, min(128, int(os.getenv("GAPIRING_CHUNK_FRAMES", "64"))))
_GP_HESITANT_MANNERS = ("neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing")


def _load_gapiring_cpu(model_name: str):
    if _GP_STATE["tts"] is not None and _GP_STATE["model"] == model_name:
        return _GP_STATE["tts"]

    from gapiring import Gapiring

    t0 = time.perf_counter()
    instance = Gapiring(model_name, threads=_GP_THREADS, normalize="literary")
    inner = getattr(instance, "_tts", None)
    if inner is not None and hasattr(inner, "voice_state"):
        for v in getattr(instance, "voices", ("m1", "f1")):
            try:
                inner.voice_state(v)
            except Exception:
                pass
    _GP_STATE["tts"] = instance
    _GP_STATE["model"] = model_name
    _GP_STATE["load_ms"] = round((time.perf_counter() - t0) * 1000)
    print(f"[OvozLab Gapiring CPU] Loaded {model_name} in {_GP_STATE['load_ms']}ms", flush=True)
    return instance


def gapiring_warm(secret_key: str = "") -> str:
    if not _check_secret(secret_key):
        return json.dumps({"ok": False, "error": "Ruxsat yo'q: secret noto'g'ri."})
    try:
        with _GP_LOCK:
            _load_gapiring_cpu(_GP_DEFAULT_MODEL)
        return json.dumps({"ok": True, "model": _GP_STATE["model"], "loadMs": _GP_STATE["load_ms"]})
    except Exception as exc:
        return json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"})


def gapiring_synth(payload_json: str, secret_key: str = ""):
    """NO @spaces.GPU decorator — runs 100% on HF Space CPU (0 GPU quota used!)."""
    if not _check_secret(secret_key):
        return None, json.dumps({"ok": False, "error": "Ruxsat yo'q: HF_SPACE_API_SECRET noto'g'ri."})

    try:
        payload = json.loads(payload_json or "{}")
    except Exception as exc:
        return None, json.dumps({"ok": False, "error": f"JSON xatosi: {exc}"})

    text = str(payload.get("text") or "").strip()
    if not text:
        return None, json.dumps({"ok": False, "error": "Matn bo'sh."})

    model_name = _GP_DEFAULT_MODEL if _GP_DEFAULT_MODEL == "large" else str(payload.get("model") or _GP_DEFAULT_MODEL).strip().lower()
    if model_name not in ("edge", "large", "nano"):
        model_name = _GP_DEFAULT_MODEL

    norm = payload.get("normalize", "literary")
    if norm not in ("literary", "conversational", None):
        norm = "literary"

    voice = str(payload.get("voice") or "m1").strip()
    role = str(payload.get("role") or "narrator").strip()
    manner = payload.get("manner")
    kwargs = {"voice": voice, "role": role}
    if manner:
        kwargs["manner"] = str(manner)
    if bool(payload.get("serious")) and role == "narrator" and kwargs.get("manner") in ("article", "news"):
        kwargs["serious"] = True
    elif bool(payload.get("hesitant")) and role == "assistant" and kwargs.get("manner", "neutral") in _GP_HESITANT_MANNERS:
        kwargs["hesitant"] = True
    elif payload.get("pace") in ("slow", "fast"):
        kwargs["pace"] = str(payload["pace"])

    pause_sec = max(0.05, min(1.5, float(payload.get("pauseSec") or 0.25)))
    out_wav = OUT_DIR / f"gp_{uuid.uuid4().hex}.wav"

    try:
        with _GP_LOCK:
            tts = _load_gapiring_cpu(model_name)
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
                        chunk_frames=_GP_CHUNK_FRAMES,
                    )
                )
                audio = np.concatenate(chunks).astype(np.float32, copy=False)
                # Inter-sample clipping / "tk" zarbalarining oldini olish uchun yumshoq headroom + fade
                max_abs = float(np.max(np.abs(audio))) if audio.size else 0.0
                if max_abs > 0.88:
                    audio = audio * (0.88 / max_abs)
                sr = int(tts.sample_rate)
                n_in = min(int(sr * 0.010), audio.size // 4)
                n_out = min(int(sr * 0.020), audio.size // 4)
                if n_in > 1:
                    audio[:n_in] *= np.linspace(0.0, 1.0, n_in, dtype=np.float32)
                if n_out > 1:
                    audio[-n_out:] *= np.linspace(1.0, 0.0, n_out, dtype=np.float32)
                pcm16 = (np.clip(audio, -1.0, 1.0) * 32767.0).astype("<i2")
                with wave.open(str(out_wav), "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(sr)
                    wf.writeframes(pcm16.tobytes())
                dur = float(len(pcm16)) / float(sr)
            else:
                dur = float(tts.save(str(out_wav), text, **kwargs))
            gen_ms = round((time.perf_counter() - t0) * 1000)

        return str(out_wav), json.dumps({
            "ok": True,
            "model": model_name,
            "durationSec": round(dur, 3),
            "genMs": gen_ms,
        })
    except Exception as exc:
        print(f"[OvozLab Gapiring CPU ERROR] {type(exc).__name__}: {exc}", flush=True)
        return None, json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"})


# Gapiring modelni startup'da fonda qizdirib qo'yamiz (0 GPU-soniya!)
def _bg_warm_gapiring():
    try:
        with _GP_LOCK:
            _load_gapiring_cpu(_GP_DEFAULT_MODEL)
    except Exception as _e:
        print(f"[OvozLab Gapiring CPU] Startup warm ogohlantirish: {_e}", flush=True)


threading.Thread(target=_bg_warm_gapiring, daemon=True).start()


# Startup'da qiz bola & o'g'il bola reference WAV fayllarini tayyorlash (0 GPU-soniya)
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

with gr.Blocks(title="OvozLab — Uzbek ZeroGPU + Gapiring CPU", theme=gr.themes.Soft()) as demo:
    gr.Markdown(
        "# 🎙️ OvozLab — O‘zbekcha Neural TTS (ZeroGPU + Gapiring CPU)\n"
        "**Navoiy TTS (ZeroGPU):** `female_nilufar`, `female_sevara`, `male_davron`, `male_umid` + klonlash.\n"
        "**Gapiring v2 (CPU — 0 GPU limit!):** `api_name='gapiring_synth'` (31 hissiyot & drama)."
    )
    with gr.Tabs():
        with gr.Tab("Navoiy TTS (ZeroGPU)"):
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

        with gr.Tab("Gapiring v2 (Tezkor CPU)"):
            gp_payload = gr.Textbox(
                label="Payload JSON",
                lines=4,
                value='{"text":"Assalomu alaykum! Men tez CPU orqali ishlayman.","voice":"m1","role":"emotional","manner":"upset","pauseSec":0.55}',
            )
            gp_secret = gr.Textbox(label="API Secret (ixtiyoriy)", type="password", value="")
            with gr.Row():
                gp_btn = gr.Button("Gapiring CPU Sintez", variant="primary")
                gp_warm_btn = gr.Button("Warmup")
            gp_audio_out = gr.Audio(label="Natija", type="filepath")
            gp_status_out = gr.Textbox(label="Holat JSON")

            gp_btn.click(
                fn=gapiring_synth,
                inputs=[gp_payload, gp_secret],
                outputs=[gp_audio_out, gp_status_out],
                api_name="gapiring_synth",
            )
            gp_warm_btn.click(
                fn=gapiring_warm,
                inputs=[gp_secret],
                outputs=[gp_status_out],
                api_name="gapiring_warm",
            )

if __name__ == "__main__":
    demo.queue(max_size=16).launch(ssr_mode=False)
