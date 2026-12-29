# OvozLab

O‘zbek tilida tiniq, tabiiy va murakkab gaplarni to‘g‘ri intonatsiya bilan o‘qiy oladigan **Neural TTS Studio + Render + ChatGPT MCP** platformasi.

**100% bulutda (cloud)** ishlaydi — laptop o‘chiq bo‘lsa ham sayt va ChatGPT MCP 24/7 ishlaydi:

```text
GitHub (kod) → Render (sayt + ChatGPT MCP) → Hugging Face ZeroGPU Space (Navoiy TTS / Sayro / Chatterbox)
```

## Asosiy imkoniyatlar
- **Qiz bola va o‘g‘il bola o‘zbekcha ovozlar:**
  - HF ZeroGPU (`aisha-org/navoiy-tts`): **Nilufar (AI)**, **Sevara (AI)**, **Davron (AI)**, **Umid (AI)** + rozilik bilan yangi ovoz klonlash.
  - Darhol kalitsiz ishlaydigan `edge-tts`: **Madina**, **Malika**, **Nigora**, **Sardor**, **Bobur** (avtomatik fallback bilan).
  - Ixtiyoriy rasmiy **ElevenLabs API** (`eleven_v4`, `eleven_v4_turbo`, `eleven_v3`, `eleven_flash_v2_5`, `language_code: "uz"`).
- **Murakkab o‘zbekcha matn dvigateli (`packages/uzbek-nlp`):**
  - `o‘`, `g‘`, `’` apostroflar, Kirill ↔ Lotin transliteratsiya.
  - Sonlar, sanalar, vaqt (`soat 15:30 da` → `soat o‘n besh o‘ttizda`), valyuta (`$1,250.50`, `so‘m`, `€`), foiz, telefon raqamlar va qisqartmalar (`O‘zR`, `AI`, `API`, `PDF`).
  - Hissiyot va pauza teglari (`[xursand]`, `[iliq]`, `[pichirlab]`, `[kulib]`, `[pauza: 0.8s]`).
  - Uzun gaplarni tabiiy joylardan bo‘lish va `ffmpeg` broadcast mastering (`-16 LUFS`, MP3 / WAV / Telegram OGG).
- **ElevenLabs uslubida Dark Studio UI (`apps/web`):** desktop va mobilga mos Studio, ko‘p ovozli Dialog/Podkast, Ovozlar & Klonlash, Talaffuz lug‘ati, Tarix va ChatGPT MCP ulash markazi.
- **ChatGPT & GPT integratsiyasi (`apps/server`):** Streamable HTTP `/mcp` (8 ta tool) + OAuth 2.1 (PKCE S256 + DCR) + Bearer API kalit + `/openapi.json` (Custom GPT Actions).

## Ishga tushirish va bulutga joylashtirish
Qadamba-qadam o‘zbekcha qo‘llanma: [docs/SETUP_UZ.md](docs/SETUP_UZ.md).

> **ElevenLabs darajasidagi tabiiy ovoz uchun:** HF ZeroGPU Space’ga **sun’iy audio emas, 10–25 soniyalik haqiqiy, shovqinsiz o‘zbek qiz/yigit ovozini** (rozilik bilan!) namuna sifatida yuklang yoki Render Environment’ga ixtiyoriy `ELEVENLABS_API_KEY` qo‘shing.

## Lokal test
```bash
npm install
npm run build
npm run typecheck
npm test
```
