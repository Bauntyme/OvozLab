# OvozLab — Lightning AI Studio (Karta YO‘Q, oyiga ~22 soat BEPUL T4 GPU!)

Hugging Face ZeroGPU kuniga atigi 5 daqiqa beradi. **Lightning AI** esa **karta so‘ramasdan** (faqat telefon SMS!) oyiga **~22 soat bepul NVIDIA T4 GPU** beradi — **Navoiy TTS** GPU xotirada doim tayyor turadi (**1–3 soniyada** o‘zbekcha tiniq audio!).

## 4 qadamda ishga tushirish

1. https://lightning.ai ga kiring (Google bilan → SMS tasdiqlash, **karta kerak emas!**).
2. **`New Studio`** oching → tepada **`Switch to T4 GPU`** ni yoqing.
3. Studio terminalini ochib, shu **2 ta buyruqni** yozing:
   ```bash
   git clone https://github.com/Bauntyme/OvozLab.git
   bash OvozLab/lightning-studio/setup.sh
   ```
   *(1-chi marta ~3–5 daqiqa model va paketlarni yuklaydi; keyin diskda saqlanib qoladi!)*
4. Serverni yoqing (`HF_SPACE_API_SECRET` ga Render’dagi bir xil parolni yozing!):
   ```bash
   HF_SPACE_API_SECRET='<render-dagi-parol>' GRADIO_SHARE=1 python3 OvozLab/lightning-studio/app.py
   ```
   Terminalda **`Running on public URL: https://xxxxxx.gradio.live`** havolasi chiqadi!

## Render bilan ulash (10 soniya)
Render → **OvozLab → Environment** da **`HF_SPACE_URL`** ni shu yangi havolaga almashtiring:
```env
HF_SPACE_URL=https://xxxxxx.gradio.live
```
**`Save and deploy`** → tayyor! Endi **`https://ovozlab.onrender.com`** va **ChatGPT MCP** avtomatik Lightning T4 GPU’dagi **Navoiy TTS** dan foydalanadi!

> **Eslatma:** Free Studio 4 soatdan keyin pauzaga tushishi mumkin — qayta ishga tushirib `python3 OvozLab/lightning-studio/app.py` yozsangiz 10 soniyada yana yonadi (modellarni qayta yuklamaydi!). Lightning o‘chiq paytda Render avtomatik **`edge-tts`** ga o‘tib ishlab turadi.
