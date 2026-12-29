# OvozLab — 100% Bulutga Joylashtirish Qo‘llanmasi (Laptopsiz!)

Hech narsa laptopingizda ishlamaydi — laptopni o‘chirib qo‘ysangiz ham akangizning sayti va ChatGPT MCP 24/7 bulutda ishlaydi:

```text
GitHub (kod) → Render (sayt + ChatGPT MCP) → Hugging Face ZeroGPU Space (tiniq o‘zbekcha AI)
```

---

## 1-qadam: Kodni GitHub’ga yuklash

```bash
git init
git add .
git commit -m "OvozLab v1: Uzbek Neural TTS + Render + ChatGPT MCP + HF ZeroGPU"
git branch -M main
git remote add origin https://github.com/<USERNAME>/ovozlab-uz.git
git push -u origin main
```

---

## 2-qadam: Hugging Face ZeroGPU Space yaratish (ixtiyoriy, lekin hissiyot va klonlash uchun zo‘r!)

> Eslatma: Space’ni ulamasangiz ham **`edge-tts`** (`Madina`, `Malika`, `Nigora` qiz bola + `Sardor`, `Bobur` erkak ovozlari) Render’da darhol ishlaydi!

1. https://huggingface.co/new-space sahifasiga kiring.
2. **SDK:** `Gradio`, **Hardware:** `ZeroGPU` (Free — kuniga 5 GPU-daqiqa ≈ 15–35 daqiqa audio!).
3. `hf-space/` papkasidagi 3 ta faylni (`app.py`, `requirements.txt`, `README.md`) yangi Space’ga yuklang.
4. Space **Settings → Variables and secrets** ichida:
   - `MODEL_BACKEND` = `navoiy` *(default, Apache-2.0, `aisha-org/navoiy-tts`)*
   - `HF_SPACE_API_SECRET` = biror uzun tasodifiy parol (masalan `my-secret-xyz-123`)
   - Agar `MODEL_BACKEND=sayro` yoki `chatterbox` tanlasangiz, model sahifasida litsenziyani tasdiqlab `HF_TOKEN` ham qo‘shing.
5. Space ishga tushgach uning nomini yozib oling: `<username>/<space-nomi>`.

---

## 3-qadam: Google bilan kirishni yoqish (bepul, hamma uchun!)

1. https://console.cloud.google.com/apis/credentials sahifasiga kiring → yangi project yarating.
2. **OAuth consent screen** → **External** tanlang (ilova nomi: `OvozLab`, emailingiz) → **Publish app** qiling (Testing rejimida faqat 100 ta qo‘shilgan email kira oladi, **In production** ga o‘tkazsangiz **hamma** kira oladi!).
3. **Credentials → Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** `https://ovozlab.onrender.com`
   - **Authorized redirect URIs:** `https://ovozlab.onrender.com/api/auth/google/callback`
4. Chiqqan **`GOOGLE_CLIENT_ID`** va **`GOOGLE_CLIENT_SECRET`** ni Render → Environment’ga qo‘ying! (`GOOGLE_ALLOWED_EMAILS` ni bo‘sh qoldirsangiz **har kim** o‘z Google akkaunti bilan kira oladi, va har bir user’ning audiolari, lug‘ati, API kalitlari **alohida** saqlanadi!)

---

## 4-qadam: Render.com ga joylashtirish

1. https://dashboard.render.com ga kiring → **New → Blueprint** → GitHub repongizni tanlang (`render.yaml` avtomatik o‘qiladi!).
2. Environment o‘zgaruvchilarni to‘ldiring:
   - `PUBLIC_BASE_URL`: `https://<sizning-servis>.onrender.com`
   - `ADMIN_PASSWORD`: akangiz kirishi uchun kuchli parol
   - `HF_SPACE_URL`: `<username>/<space-nomi>` *(2-qadamdan)*
   - `HF_SPACE_API_SECRET`: 2-qadamdagi bir xil maxfiy kalit
   - *(Tavsiya)* `DATABASE_URL`: **Neon.tech** (bepul Postgres, o‘chmaydi! Render Free Postgres esa 30 kunda o‘chadi.)
   - *(Tavsiya)* `R2_*`: **Cloudflare R2** (10 GB bepul audio saqlash — redeploy’da audiolar o‘chmaydi!)
   - *(Ixtiyoriy)* `ELEVENLABS_API_KEY`: agar qachondir rasmiy ElevenLabs `eleven_v4` / `v3` ishlatmoqchi bo‘lsangiz.
3. **Apply** bosing — Docker avtomatik build bo‘ladi (~3–5 daqiqa) va sayt ochiladi!

> **Eslatma (Render Free tier):** Free web servis 15 daqiqa harakatsiz tursa uxlab qoladi (~50s uyg‘onish). ChatGPT MCP tez javob berishi uchun **Starter (\$7/oy)** yoki `/health` endpointga UptimeRobot ping ulash mumkin (oylik 750 soat ichida).

---

## 4-qadam: Akangizning ChatGPT akkauntiga MCP ulash

1. OvozLab saytiga kirib **ChatGPT MCP** bo‘limidan **`https://<sizning-servis>.onrender.com/mcp`** havolasini nusxalang.
2. ChatGPT’da **Plugins / Settings → Add custom MCP server** (yoki *Create MCP plugin*) ni oching.
3. **URL:** `https://<sizning-servis>.onrender.com/mcp`
4. **Authentication:** `OAuth` tanlang.
5. Ochilgan OvozLab ruxsat oynasida `ADMIN_PASSWORD` ni kiriting — tayyor!

Endi ChatGPT’ga shunday yozing:
- *"Quyidagi matnni tiniq qiz bola ovozida (Madina yoki Nilufar) o‘zbekcha MP3 qilib ber: ..."*
- *"Madina va Sardor ovozlarida 2 kishilik qiziqarli o‘zbekcha podkast dialogi yarat!"*
- *"Mana bu kirillcha matnni o‘zbekcha lotinga o‘girib, sonlarni to‘g‘ri talaffuz qilib audio qil."*

### Custom GPT Actions (muqobil usul)
1. **ChatGPT MCP** sahifasidan `/api/v1/keys` orqali `ovz_live_...` kalit yarating.
2. Custom GPT → **Actions → Import from URL**: `https://<sizning-servis>.onrender.com/openapi.json`
3. Auth: **API Key → Bearer** → `ovz_live_...` kalitni qo‘ying.
