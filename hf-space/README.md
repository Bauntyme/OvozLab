---
title: OvozLab Uzbek TTS (ZeroGPU)
emoji: 🎙️
colorFrom: purple
colorTo: green
sdk: gradio
sdk_version: 5.16.0
app_file: app.py
pinned: false
license: apache-2.0
---

# OvozLab — O‘zbekcha Neural TTS (ZeroGPU)

100% bulutda ishlaydigan, **qiz bola** (`female_nilufar`, `female_sevara`) va **o‘g‘il bola** (`male_davron`, `male_umid`) ovozlari hamda **rozilik bilan ovoz klonlash** imkoniyatiga ega Hugging Face ZeroGPU Space.

## Space Secrets / Variables
- `MODEL_BACKEND` (ixtiyoriy): `navoiy` (default, `aisha-org/navoiy-tts`, Apache-2.0), `sayro` (`uzlm/sayro-tts-1.7B`, gated), `chatterbox` (`abbos2332/uzbek-tts`, gated)
- `HF_SPACE_API_SECRET` (tavsiya etiladi): Render server bilan bir xil maxfiy kalit (begonalar GPU kvotangizni ishlatmasligi uchun)
- `HF_TOKEN` (faqat `sayro` yoki `chatterbox` kabi gated modellar uchun)
