"""
OvozLab — Gapiring v2 CPU Synthesis Worker (1-shot subprocess).
Render Free (512 MB RAM) uchun xavfsiz: model faqat so'rov vaqtida yuklanadi,
WAV yozib chiqadi va jarayon tugashi bilan RAM 100% bo'shaydi.
"""

import json
import os
import sys
from pathlib import Path

os.environ.setdefault("ORT_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")


def main() -> int:
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: gapiring_synth.py <payload.json> <output.wav>\n")
        return 2

    payload_path = Path(sys.argv[1])
    out_path = Path(sys.argv[2])
    payload = json.loads(payload_path.read_text(encoding="utf-8"))

    text = str(payload.get("text", "")).strip()
    if not text:
        sys.stderr.write("Text is empty.\n")
        return 2

    model_name = str(payload.get("model") or os.getenv("GAPIRING_MODEL", "edge")).strip().lower()
    if model_name not in ("edge", "large", "nano"):
        model_name = "edge"

    voice = str(payload.get("voice") or "m1").strip()
    role = str(payload.get("role") or "narrator").strip()
    manner = payload.get("manner")
    serious = bool(payload.get("serious", False))
    pace = payload.get("pace")
    normalize = payload.get("normalize", "literary")
    if normalize == "":
        normalize = None

    threads = max(1, min(4, int(os.getenv("GAPIRING_THREADS", "1"))))

    from gapiring import Gapiring

    tts = Gapiring(model_name, threads=threads, normalize=normalize)

    kwargs = {"voice": voice, "role": role}
    if manner:
        kwargs["manner"] = str(manner)

    # Gapiring v2 qoidasi: bir vaqtning o'zida bitta ixtiyoriy belgi (pace YOKI serious)
    if serious and role == "narrator" and manner in ("article", "news"):
        kwargs["serious"] = True
    elif pace in ("slow", "fast"):
        kwargs["pace"] = str(pace)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    dur = tts.save(str(out_path), text, **kwargs)
    sys.stdout.write(json.dumps({"ok": True, "durationSec": round(float(dur), 3), "model": model_name}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
