---
title: OvozLab Gapiring Fast CPU Worker
emoji: 🎙️
colorFrom: gray
colorTo: red
sdk: docker
app_port: 7860
---

# OvozLab — Gapiring v2 Fast CPU Worker

Tezkor, doim issiq (warm) Gapiring v2 server — **Hugging Face CPU Basic** (`2 vCPU`, `16 GB RAM`, 48 soat uyqu timeout, **GPU limitisiz**) yoki istalgan Docker xosting uchun.

## Render bilan ulash

1. Hugging Face’da **New Space** yarating:
   - SDK: **Docker**
   - Hardware: **CPU basic (Free — 2 vCPU · 16 GB RAM)**
2. Shu `gapiring-worker/` papkadagi 3 ta faylni (`README.md`, `Dockerfile`, `app.py`) Space’ga yuklang.
3. Space **Settings → Variables and secrets**:
   - Secret: `GAPIRING_WORKER_SECRET` = kuchli parol (masalan, `ovz_gp_...`)
   - Variable (ixtiyoriy): `GAPIRING_MODEL` = `edge` (eng tez) yoki `large` (16 GB RAM’da kinoteatr darajasidagi chuqur drama ovozi!)
4. Render’da **Environment** ga qo‘shing:
   - `GAPIRING_WORKER_URL` = `https://<username>-<space-name>.hf.space`
   - `GAPIRING_WORKER_SECRET` = xuddi o‘sha parol

Endi Render Free (`0.1 vCPU`) o‘rniga **20× kuchliroq CPU** ishlaydi va `Failed to fetch` muammosi yo‘qoladi!
