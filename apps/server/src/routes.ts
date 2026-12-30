import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import {
  ALL_EMOTIONS,
  AVAILABLE_AUDIO_TAGS,
  EMOTION_CATALOG,
  buildSpeechPlan,
  resolveEmotion,
  type EmotionKey,
} from "@ovozlab/uzbek-nlp";
import { getProviderStatuses, synthesizeDialogue, warmupGapiringWorker } from "@ovozlab/tts-core";
import {
  ADMIN_USER_ID,
  SESSION_COOKIE_NAME,
  checkLoginRateLimit,
  createSessionToken,
  generateApiKey,
  isGoogleAuthEnabled,
  isPasswordAuthEnabled,
  requireAuth,
  requireSession,
  verifyAdminPassword,
  verifyAudioToken,
  verifySessionToken,
  type AuthContext,
} from "./auth.js";
import { appConfig } from "./config.js";
import { buildAudioPublicUrl, getAllVoices, runAndPersistSynthesis } from "./mcp.js";
import {
  MEME_MOODS,
  browseOrSearchMemes,
  buildMemeTimeline,
  fetchMemeMp3Buffer,
  hasMemeTags,
  injectAutoMemesIntoText,
  isValidMemeAudioUrl,
  parseInlineMemeSegments,
  suggestMemesForText,
  synthesizeWithMemes,
  type MixedSegmentInput,
} from "./memes.js";
import { buildOpenApiSpec } from "./openapi.js";
import type { AudioStorage } from "./storage.js";
import type { DataStore, GenerationRecord } from "./store.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype.startsWith("audio/") ||
      /\.(wav|mp3|ogg|m4a|flac|webm)$/i.test(file.originalname);
    cb(null, ok);
  },
});

function getBaseUrl(req: Request): string {
  if (process.env.PUBLIC_BASE_URL?.trim()) return appConfig.publicBaseUrl;
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0] || req.protocol || "http";
  return `${proto}://${req.headers.host || `localhost:${appConfig.port}`}`;
}

function getAuth(req: Request): AuthContext {
  return (req as Request & { auth: AuthContext }).auth;
}

export function registerApiRoutes(app: Express, store: DataStore, storage: AudioStorage): void {
  // === Health Check ===
  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: "ovozlab",
      time: new Date().toISOString(),
      database: store.mode,
      storage: storage.mode,
      googleAuthEnabled: isGoogleAuthEnabled(),
      gapiringEnabled: appConfig.provider.gapiringEnabled !== false,
      gapiringMode: appConfig.provider.gapiringWorkerUrl ? "remote" : "local",
      gapiringModel: appConfig.provider.gapiringModel || "edge",
      emotionsCount: ALL_EMOTIONS.length,
      hfSpaceConfigured: Boolean(appConfig.provider.hfSpaceUrl),
      elevenLabsConfigured: Boolean(appConfig.provider.elevenLabsApiKey),
    });
  });

  // === Public Privacy Policy & Terms (Google OAuth Branding / Publish uchun) ===
  const legalPage = (title: string, bodyHtml: string) => `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} — OvozLab</title>
<style>
  body { margin:0; font-family:Inter,system-ui,sans-serif; background:#0B0B0C; color:#F4F4F5; line-height:1.65; }
  main { max-width:740px; margin:0 auto; padding:56px 20px 64px; }
  a { color:#E85D2F; text-decoration:none; }
  a:hover { text-decoration:underline; }
  h1 { color:#fff; font-size:28px; letter-spacing:-0.03em; margin:0 0 8px; }
  h2 { color:#F4F4F5; font-size:16px; margin-top:26px; }
  p, li { color:#A1A1AA; font-size:14px; }
  .badge { display:inline-block; border:1px solid rgba(255,255,255,.12); background:#111113; color:#A1A1AA; font-family:monospace; font-size:11px; letter-spacing:.08em; text-transform:uppercase; padding:4px 8px; border-radius:6px; margin-bottom:16px; }
  .card { background:#111113; border:1px solid rgba(255,255,255,.07); border-radius:12px; padding:24px 28px; margin-top:20px; }
</style>
</head>
<body>
  <main>
    <div class="badge">OvozLab</div>
    <h1>${title}</h1>
    <p><a href="/">← OvozLab Studio’ga qaytish</a></p>
    <div class="card">${bodyHtml}</div>
    <p style="margin-top:24px;font-size:12px;color:#6b7280;">So‘nggi yangilanish: 2026-yil 29-dekabr • OvozLab (https://ovozlab.onrender.com)</p>
  </main>
</body>
</html>`;

  app.get("/privacy", (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(
      legalPage(
        "Maxfiylik siyosati (Privacy Policy)",
        `<h2>1. Qanday ma’lumotlar olinadi</h2>
         <p>OvozLab Google orqali kirishda faqat asosiy profil ma’lumotlarini oladi: <strong>ism, email manzil va profil rasmi</strong> (<code>openid email profile</code>). Biz Google akkauntingizning paroli, xatlari yoki fayllariga kirmaymiz.</p>
         <h2>2. Ma’lumotlardan foydalanish</h2>
         <ul>
           <li>Shaxsiy kabinetingizni yaratish va siz yaratgan audio, lug‘at hamda API kalitlarni boshqa foydalanuvchilardan ajratib saqlash uchun.</li>
           <li>ChatGPT / MCP orqali o‘zingizning OvozLab akkauntingizga xavfsiz ulanish uchun (OAuth 2.1).</li>
         </ul>
         <h2>3. Ma’lumotlarni saqlash va o‘chirish</h2>
         <p>Ma’lumotlar PostgreSQL bazasida xavfsiz saqlanadi va uchinchi shaxslarga sotilmaydi. O‘zingiz yaratgan audio va API kalitlarni istalgan vaqtda ilova ichidan o‘chirishingiz mumkin.</p>
         <h2>4. Voice synthesis (matndan ovoz)</h2>
         <p>Siz kiritgan matn ovozga aylantirish uchun tanlangan TTS dvigateliga (masalan, Navoiy TTS GPU yoki ElevenLabs) yuboriladi. Ovoz klonlash faqat ovoz egasining aniq roziligi bilan ruxsat etiladi.</p>`
      )
    );
  });

  app.get("/terms", (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(
      legalPage(
        "Foydalanish shartlari (Terms of Service)",
        `<h2>1. Xizmatdan foydalanish</h2>
         <p>OvozLab — o‘zbek tilida matnni nutqqa aylantirish (TTS) va MCP orqali AI yordamchilarga ulash platformasi. Xizmat “boricha” (as is) taqdim etiladi.</p>
         <h2>2. Taqiqlangan harakatlar</h2>
         <ul>
           <li>Boshqa shaxsning roziligisiz uning ovozini klonlash, aldash, firibgarlik yoki zararli maqsadlarda foydalanish taqiqlanadi.</li>
           <li>Server yoki tashqi TTS xizmatlariga haddan tashqari yuklama berish (spam/abuse) taqiqlanadi.</li>
         </ul>
         <h2>3. Javobgarlik</h2>
         <p>Foydalanuvchi o‘zi kiritgan matn, yuklagan ovoz namunasi va yaratilgan audio kontentning qonuniyligi uchun to‘liq javobgardir.</p>`
      )
    );
  });

  // === OpenAPI 3.1 ===
  app.get("/openapi.json", (req: Request, res: Response) => {
    res.json(buildOpenApiSpec(getBaseUrl(req)));
  });

  // === Auth discovery (public) ===
  app.get("/api/auth/providers", (_req: Request, res: Response) => {
    res.json({
      googleEnabled: isGoogleAuthEnabled(),
      passwordEnabled: isPasswordAuthEnabled(),
    });
  });

  // === Admin Password Login (fallback / local dev) ===
  app.post("/api/auth/login", (req: Request, res: Response) => {
    if (!isPasswordAuthEnabled()) {
      res.status(403).json({ error: "Parol bilan kirish o‘chirilgan. Google bilan kiring." });
      return;
    }
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: "Juda ko‘p urinish. 10 daqiqadan keyin qayta urinib ko‘ring." });
      return;
    }
    const schema = z.object({ password: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !verifyAdminPassword(parsed.data.password)) {
      res.status(401).json({ error: "Parol noto‘g‘ri." });
      return;
    }
    const token = createSessionToken({
      userId: ADMIN_USER_ID,
      username: appConfig.adminUsername,
      name: "Admin",
      role: "admin",
    });
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: appConfig.isProd,
      maxAge: 1000 * 60 * 60 * 24 * 14,
      path: "/",
    });
    res.json({
      ok: true,
      user: {
        id: ADMIN_USER_ID,
        name: "Admin",
        username: appConfig.adminUsername,
        role: "admin",
      },
    });
  });

  app.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  });

  app.get("/api/auth/me", (req: Request, res: Response) => {
    const session = verifySessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    if (!session) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        id: session.userId,
        email: session.email,
        name: session.name || session.username,
        picture: session.picture,
        role: session.role,
      },
    });
  });

  // === Protected REST API ===
  const authMw = requireAuth(store);
  const sessMw = requireSession();

  app.get("/api/v1/providers", authMw, (req: Request, res: Response) => {
    res.json({
      providers: getProviderStatuses(appConfig.provider),
      audioTags: AVAILABLE_AUDIO_TAGS,
      database: store.mode,
      storage: storage.mode,
      mcpUrl: `${getBaseUrl(req)}/mcp`,
      openApiUrl: `${getBaseUrl(req)}/openapi.json`,
      audioTtlDays: appConfig.audioTtlDays,
    });
  });

  app.get("/api/v1/voices", authMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    let voices = await getAllVoices(store, getBaseUrl(req), auth.userId);
    const gender = req.query.gender as string | undefined;
    const catalog = req.query.catalog as string | undefined;
    const language = req.query.language as string | undefined;
    if (gender === "female" || gender === "male") {
      voices = voices.filter((v) => v.gender === gender);
    }
    if (catalog) {
      voices = voices.filter((v) => v.catalog === catalog);
    }
    if (language) {
      const l = language.trim().toLowerCase();
      voices = voices.filter((v) => v.languages.includes(l));
    }
    res.json({ voices });
  });

  app.post(
    "/api/v1/voices/clone",
    sessMw,
    upload.single("audio"),
    async (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: "Audio namuna (.wav/.mp3/.ogg) yuklang." });
        return;
      }
      const consent = req.body.consentConfirmed === "true" || req.body.consentConfirmed === true;
      if (!consent) {
        res.status(400).json({ error: "Ovoz egasining roziligini tasdiqlash majburiy." });
        return;
      }
      const name = String(req.body.name || "").trim().slice(0, 60);
      const gender = req.body.gender === "male" ? "male" : "female";
      if (!name) {
        res.status(400).json({ error: "Ovoz nomini kiriting." });
        return;
      }

      const auth = getAuth(req);
      const id = `clone-${randomUUID().slice(0, 8)}`;
      const ext = (req.file.originalname.split(".").pop() || "wav")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const storageKey = `refs/${id}.${ext || "wav"}`;
      await storage.put(storageKey, req.file.buffer, req.file.mimetype || "audio/wav");

      const now = new Date().toISOString();
      await store.saveCustomVoice({
        id,
        userId: auth.userId,
        name,
        gender,
        ageLabelUz: gender === "female" ? "Klonlangan (Qiz/Ayol)" : "Klonlangan (Yigit/Erkak)",
        styleLabelUz: "Maxsus klon (HF GPU)",
        descriptionUz: String(
          req.body.description || "Foydalanuvchi roziligi bilan yuklangan ovoz namunasi."
        ).slice(0, 200),
        referenceStorageKey: storageKey,
        consentConfirmed: true,
        consentAt: now,
        createdAt: now,
      });

      res.status(201).json({ ok: true, id, name, gender });
    }
  );

  app.delete("/api/v1/voices/:id", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const id = String(req.params.id);
    const scopeUser = auth.role === "admin" ? undefined : auth.userId;
    const removed = await store.deleteCustomVoice(id, scopeUser);
    if (!removed) {
      res.status(404).json({ error: "Ovoz topilmadi." });
      return;
    }
    await storage.delete(removed.referenceStorageKey);
    res.json({ ok: true });
  });

  app.post("/api/v1/normalize", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      text: z.string().min(1).max(60000),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
      pauseScale: z.number().min(0.4).max(2.0).optional().default(1.0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri so‘rov." });
      return;
    }
    const auth = getAuth(req);
    const rules = await store.listRules(auth.userId);
    const plan = buildSpeechPlan(parsed.data.text, {
      scriptMode: parsed.data.scriptMode,
      pauseScale: parsed.data.pauseScale,
      customRules: rules.map((r) => ({
        pattern: r.pattern,
        replacement: r.replacement,
        isRegex: r.isRegex,
        caseSensitive: r.caseSensitive,
      })),
    });
    res.json(plan);
  });

  app.get("/api/v1/emotions", authMw, (_req: Request, res: Response) => {
    res.json({
      emotions: EMOTION_CATALOG,
      audioTags: AVAILABLE_AUDIO_TAGS,
      dramaPresets: EMOTION_CATALOG.filter((e) => e.group === "drama").map((e) => e.key),
    });
  });

  app.get("/api/v1/status/fast", authMw, (_req: Request, res: Response) => {
    res.json({
      ok: true,
      gapiringEnabled: appConfig.provider.gapiringEnabled !== false,
      gapiringMode: appConfig.provider.gapiringWorkerUrl ? "remote" : "local",
      gapiringModel: appConfig.provider.gapiringModel || "edge",
      navoiyConfigured: Boolean(appConfig.provider.hfSpaceUrl),
      elevenLabsConfigured: Boolean(appConfig.provider.elevenLabsApiKey),
      emotionsCount: ALL_EMOTIONS.length,
    });
  });

  app.post("/api/v1/warmup", authMw, (_req: Request, res: Response) => {
    warmupGapiringWorker(appConfig.provider).catch(() => undefined);
    res.json({
      ok: true,
      warming: appConfig.provider.gapiringEnabled !== false,
      mode: appConfig.provider.gapiringWorkerUrl ? "remote" : "local",
    });
  });

  // Tezkor binary audio stream (JSON roundtrip va base64 overhead yo'q — bot/API lar uchun!)
  app.post("/api/v1/tts/stream", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      text: z.string().min(1).max(60000),
      voiceId: z.string().optional().default("gp-m1-news"),
      provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional().default("auto"),
      emotion: z.string().optional(),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      naturalPauses: z.boolean().optional().default(false),
      normalizeStyle: z.enum(["literary", "conversational"]).optional().default("literary"),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      normalizeText: z.boolean().optional().default(true),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri so‘rov." });
      return;
    }
    const auth = getAuth(req);
    const t0 = Date.now();
    try {
      const out = await runAndPersistSynthesis({
        store,
        storage,
        baseUrl: getBaseUrl(req),
        userId: auth.userId,
        source: auth.kind === "session" ? "web" : "api",
        actor: auth.actor,
        ...parsed.data,
        emotion: resolveEmotion(parsed.data.emotion) ?? "neutral",
      });
      const buf = await storage.get(out.record.storageKey);
      if (!buf) {
        res.status(500).json({ error: "Audio fayli topilmadi." });
        return;
      }
      res.setHeader("Content-Type", out.record.mimeType);
      res.setHeader("X-Audio-Id", out.record.id);
      res.setHeader("X-Audio-Duration-Ms", String(out.record.durationMs));
      res.setHeader("X-Provider-Used", out.record.providerUsed);
      res.setHeader("X-From-Cache", out.fromCache ? "1" : "0");
      res.setHeader("X-Gen-Ms", String(Date.now() - t0));
      res.setHeader("Content-Length", String(buf.length));
      res.end(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Sintez xatosi." });
    }
  });

  app.post("/api/v1/tts", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      text: z.string().min(1).max(60000),
      voiceId: z.string().optional().default("gp-m1-news"),
      provider: z
        .enum(["auto", "gapiring", "hf_space", "elevenlabs"])
        .optional()
        .default("auto"),
      model: z.string().optional(),
      emotion: z.string().optional().default("neutral"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      naturalPauses: z.boolean().optional().default(false),
      normalizeStyle: z.enum(["literary", "conversational"]).optional().default("literary"),
      stability: z.number().min(0).max(1).optional(),
      similarityBoost: z.number().min(0).max(1).optional(),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      normalizeText: z.boolean().optional().default(true),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
      pauseScale: z.number().min(0.4).max(2.0).optional().default(1.0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri so‘rov." });
      return;
    }

    const auth = getAuth(req);
    const t0 = Date.now();
    try {
      const out = await runAndPersistSynthesis({
        store,
        storage,
        baseUrl: getBaseUrl(req),
        userId: auth.userId,
        source: auth.kind === "session" ? "web" : "api",
        actor: auth.actor,
        ...parsed.data,
        emotion: resolveEmotion(parsed.data.emotion) ?? "neutral",
      });
      res.json({
        ...out.record,
        audioUrl: out.audioUrl,
        fallbackReason: out.fallbackReason,
        fromCache: out.fromCache,
        usedMemes: "usedMemes" in out ? out.usedMemes : undefined,
        generationMs: Date.now() - t0,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Sintez xatosi." });
    }
  });

  app.post("/api/v1/dialogue", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      lines: z
        .array(
          z.object({
            speaker: z.string().optional(),
            voiceId: z.string().min(1),
            provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional(),
            text: z.string().min(1),
            emotion: z.string().optional(),
            pauseAfterMs: z.number().int().min(100).max(3000).optional(),
          })
        )
        .min(1)
        .max(50),
      provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional().default("auto"),
      model: z.string().optional(),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      normalizeText: z.boolean().optional().default(true),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri dialog so‘rovi." });
      return;
    }

    const auth = getAuth(req);
    const t0 = Date.now();
    try {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, getBaseUrl(req), auth.userId),
        store.listRules(auth.userId),
      ]);
      const result = await synthesizeDialogue(
        {
          ...parsed.data,
          lines: parsed.data.lines.map((l) => ({
            ...l,
            emotion: resolveEmotion(l.emotion),
          })),
          customRules: rules.map((r) => ({
            pattern: r.pattern,
            replacement: r.replacement,
            isRegex: r.isRegex,
            caseSensitive: r.caseSensitive,
          })),
        },
        appConfig.provider,
        voices
      );
      const id = randomUUID();
      const storageKey = `audio/${id}.${result.format}`;
      const stored = await storage.put(storageKey, result.audioBuffer, result.mimeType);
      const record: GenerationRecord = {
        id,
        userId: auth.userId,
        rawText: parsed.data.lines.map((l) => `${l.speaker || l.voiceId}: ${l.text}`).join("\n"),
        normalizedText: result.normalizedText,
        voiceId: "dialogue",
        voiceName: result.voiceName,
        providerUsed: result.providerUsed,
        modelUsed: result.modelUsed,
        format: result.format,
        mimeType: result.mimeType,
        durationMs: result.durationMs,
        charCount: result.charCount,
        chunkCount: result.chunkCount,
        cacheKey: result.cacheKey,
        storageKey,
        publicUrl: stored.publicUrl,
        source: auth.kind === "session" ? "web" : "api",
        fallbackUsed: result.fallbackUsed,
        createdAt: new Date().toISOString(),
      };
      const providersUsed = result.providersUsed ?? [result.providerUsed];
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId: auth.userId,
        source: record.source,
        action: "synthesize_dialogue",
        detail: `${parsed.data.lines.length} qator (${providersUsed.join(" + ")}) • ${Math.round(record.durationMs / 100) / 10}s`,
        actor: auth.actor,
        createdAt: record.createdAt,
      });
      res.json({
        ...record,
        providersUsed,
        lineDetails: result.lineDetails,
        isMixed: providersUsed.length > 1,
        generationMs: Date.now() - t0,
        audioUrl: buildAudioPublicUrl(getBaseUrl(req), record),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Dialog xatosi." });
    }
  });

  // === Memlar (MyInstants jonli katalog + aqlli aralashtirish) ===
  app.get("/api/v1/memes/moods", authMw, (_req: Request, res: Response) => {
    res.json({
      moods: MEME_MOODS.map((m) => ({
        id: m.id,
        labelUz: m.labelUz,
        labelEn: m.labelEn,
        queries: m.queries,
      })),
    });
  });

  app.get("/api/v1/memes", authMw, async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
      const region = typeof req.query.region === "string" ? req.query.region : "us";
      const mood = typeof req.query.mood === "string" ? req.query.mood : undefined;
      const page = Math.max(1, Math.min(30, Number(req.query.page || 1) || 1));
      const limit = Math.max(1, Math.min(80, Number(req.query.limit || 36) || 36));
      const data = await browseOrSearchMemes({ query: q, region, mood, page, limit });
      res.json({
        ...data,
        moods: MEME_MOODS.map((m) => ({ id: m.id, labelUz: m.labelUz, labelEn: m.labelEn })),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Memlarni yuklab bo‘lmadi.",
      });
    }
  });

  app.post("/api/v1/memes/suggest", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      text: z.string().min(1).max(15000),
      maxMemes: z.number().int().min(1).max(6).optional().default(3),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri so‘rov." });
      return;
    }
    try {
      const suggestions = await suggestMemesForText(
        parsed.data.text,
        parsed.data.maxMemes,
        parsed.data.region
      );
      res.json({ suggestions });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Mem tavsiya qilib bo‘lmadi.",
      });
    }
  });

  // Brauzerda CORS/hotlink muammosiz va SSRF xavfisiz MP3 preview & download proxy
  app.get("/api/v1/memes/audio", authMw, async (req: Request, res: Response) => {
    const url = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!isValidMemeAudioUrl(url)) {
      res.status(400).json({ error: "Noto‘g‘ri mem manzili." });
      return;
    }
    try {
      const buf = await fetchMemeMp3Buffer(url, appConfig.provider.ffmpegPath || "ffmpeg");
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "public, max-age=86400");
      if (req.query.download === "1") {
        const safeName = (
          (typeof req.query.name === "string" ? req.query.name : url.split("/").pop() || "meme")
            .replace(/[^A-Za-z0-9_-]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60) || "meme"
        );
        res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp3"`);
      }
      const range = req.headers.range;
      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), buf.length - 1) : buf.length - 1;
          if (start <= end && start < buf.length) {
            res.status(206);
            res.setHeader("Content-Range", `bytes ${start}-${end}/${buf.length}`);
            res.setHeader("Content-Length", String(end - start + 1));
            res.end(buf.subarray(start, end + 1));
            return;
          }
        }
      }
      res.setHeader("Content-Length", String(buf.length));
      res.end(buf);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Mem audioni yuklab bo‘lmadi.",
      });
    }
  });

  app.post("/api/v1/tts/memes", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      text: z.string().min(1).max(30000).optional(),
      segments: z
        .array(
          z.discriminatedUnion("type", [
            z.object({
              type: z.literal("speech"),
              text: z.string().min(1),
              voiceId: z.string().optional(),
              emotion: z.string().optional(),
              pauseAfterMs: z.number().int().min(0).max(2000).optional(),
            }),
            z.object({
              type: z.literal("meme"),
              query: z.string().min(1),
              maxDurationSec: z.number().min(0.5).max(60).optional(),
              pauseAfterMs: z.number().int().min(0).max(2000).optional(),
            }),
          ])
        )
        .min(1)
        .max(40)
        .optional(),
      voiceId: z.string().optional().default("gp-m1-news"),
      provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional().default("auto"),
      emotion: z.string().optional().default("neutral"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      autoPlace: z.boolean().optional().default(false),
      maxMemes: z.number().int().min(1).max(6).optional().default(3),
      maxMemeSec: z.number().min(0.5).max(60).optional(),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri so‘rov." });
      return;
    }

    const auth = getAuth(req);
    const t0 = Date.now();
    try {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, getBaseUrl(req), auth.userId),
        store.listRules(auth.userId),
      ]);
      const defaultEmotion = resolveEmotion(parsed.data.emotion) ?? "neutral";
      let segs: MixedSegmentInput[];
      if (parsed.data.segments && parsed.data.segments.length > 0) {
        segs = parsed.data.segments.map((s) =>
          s.type === "speech"
            ? { ...s, emotion: resolveEmotion(s.emotion) ?? defaultEmotion }
            : s
        );
      } else if (parsed.data.text?.trim()) {
        let finalText = parsed.data.text.trim();
        if (parsed.data.autoPlace && !hasMemeTags(finalText)) {
          const injected = await injectAutoMemesIntoText(
            finalText,
            parsed.data.maxMemes,
            parsed.data.region
          );
          finalText = injected.text;
        }
        segs = parseInlineMemeSegments(finalText);
      } else {
        res.status(400).json({ error: "text yoki segments kiriting." });
        return;
      }

      const mixed = await synthesizeWithMemes({
        segments: segs,
        defaultVoiceId: parsed.data.voiceId,
        provider: parsed.data.provider,
        emotion: defaultEmotion,
        speed: parsed.data.speed,
        format: parsed.data.format,
        region: parsed.data.region,
        maxMemeSec: parsed.data.maxMemeSec,
        customRules: rules.map((r) => ({
          pattern: r.pattern,
          replacement: r.replacement,
          isRegex: r.isRegex,
          caseSensitive: r.caseSensitive,
        })),
        config: appConfig.provider,
        availableVoices: voices,
      });

      const id = randomUUID();
      const storageKey = `audio/${id}.${mixed.format}`;
      const stored = await storage.put(storageKey, mixed.audioBuffer, mixed.mimeType);
      const record: GenerationRecord = {
        id,
        userId: auth.userId,
        rawText:
          parsed.data.text ||
          segs.map((s) => (s.type === "speech" ? s.text : `[mem: ${s.query}]`)).join(" "),
        normalizedText: mixed.normalizedText,
        voiceId: mixed.voiceId,
        voiceName: mixed.voiceName,
        providerUsed: mixed.providerUsed,
        modelUsed: mixed.modelUsed,
        format: mixed.format,
        mimeType: mixed.mimeType,
        durationMs: mixed.durationMs,
        charCount: mixed.charCount,
        chunkCount: mixed.chunkCount,
        cacheKey: mixed.cacheKey,
        storageKey,
        publicUrl: stored.publicUrl,
        source: auth.kind === "session" ? "web" : "api",
        fallbackUsed: mixed.fallbackUsed,
        createdAt: new Date().toISOString(),
      };
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId: auth.userId,
        source: record.source,
        action: "synthesize_with_memes",
        detail: `${mixed.voiceName} • ${mixed.usedMemes.length} mem • ${Math.round(record.durationMs / 100) / 10}s`,
        actor: auth.actor,
        createdAt: record.createdAt,
      });
      res.json({
        ...record,
        providersUsed: mixed.providersUsed,
        usedMemes: mixed.usedMemes,
        generationMs: Date.now() - t0,
        audioUrl: buildAudioPublicUrl(getBaseUrl(req), record),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Mem sintez xatosi." });
    }
  });

  app.post("/api/v1/memes/timeline", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      events: z
        .array(
          z.object({
            startSec: z.number().min(0).max(300),
            type: z.enum(["meme", "speech"]).optional().default("meme"),
            query: z.string().optional(),
            text: z.string().optional(),
            voiceId: z.string().optional(),
            emotion: z.string().optional(),
            maxDurationSec: z.number().min(0.5).max(60).optional(),
            volumeDb: z.number().min(-12).max(3).optional(),
          })
        )
        .min(1)
        .max(25),
      totalDurationSec: z.number().min(1).max(300).optional(),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Noto‘g‘ri timeline so‘rovi." });
      return;
    }

    const auth = getAuth(req);
    const t0 = Date.now();
    try {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, getBaseUrl(req), auth.userId),
        store.listRules(auth.userId),
      ]);
      const built = await buildMemeTimeline({
        events: parsed.data.events.map((e) => ({
          ...e,
          emotion: resolveEmotion(e.emotion),
        })),
        totalDurationSec: parsed.data.totalDurationSec,
        format: parsed.data.format,
        region: parsed.data.region,
        customRules: rules.map((r) => ({
          pattern: r.pattern,
          replacement: r.replacement,
          isRegex: r.isRegex,
          caseSensitive: r.caseSensitive,
        })),
        config: appConfig.provider,
        availableVoices: voices,
      });

      const id = randomUUID();
      const storageKey = `audio/${id}.${built.format}`;
      const stored = await storage.put(storageKey, built.audioBuffer, built.mimeType);
      const record: GenerationRecord = {
        id,
        userId: auth.userId,
        rawText: built.placed.map((p) => `[${p.startSec}s] ${p.title}`).join(" • "),
        normalizedText: built.placed.map((p) => `[${p.startSec}s] ${p.title}`).join("\n"),
        voiceId: "timeline",
        voiceName: `Timeline (${built.placed.length} effekt)`,
        providerUsed: "gapiring",
        modelUsed: built.modelUsed,
        format: built.format,
        mimeType: built.mimeType,
        durationMs: built.durationMs,
        charCount: 0,
        chunkCount: built.placed.length,
        cacheKey: `tl-${randomUUID()}`,
        storageKey,
        publicUrl: stored.publicUrl,
        source: auth.kind === "session" ? "web" : "api",
        fallbackUsed: false,
        createdAt: new Date().toISOString(),
      };
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId: auth.userId,
        source: record.source,
        action: "build_meme_timeline",
        detail: `${built.placed.length} effekt • ${Math.round(record.durationMs / 100) / 10}s`,
        actor: auth.actor,
        createdAt: record.createdAt,
      });
      res.json({
        ...record,
        placed: built.placed,
        generationMs: Date.now() - t0,
        audioUrl: buildAudioPublicUrl(getBaseUrl(req), record),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Timeline yaratish xatosi." });
    }
  });

  app.get("/api/v1/history", authMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const baseUrl = getBaseUrl(req);
    const items = await store.listGenerations(limit, search, auth.userId);
    res.json({
      items: items.map((r) => ({ ...r, audioUrl: buildAudioPublicUrl(baseUrl, r) })),
    });
  });

  app.delete("/api/v1/history/:id", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const scopeUser = auth.role === "admin" ? undefined : auth.userId;
    const removed = await store.deleteGeneration(String(req.params.id), scopeUser);
    if (!removed) {
      res.status(404).json({ error: "Topilmadi." });
      return;
    }
    await storage.delete(removed.storageKey);
    res.json({ ok: true });
  });

  // === Dictionary (per user) ===
  app.get("/api/v1/dictionary", authMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    res.json({ rules: await store.listRules(auth.userId) });
  });

  app.post("/api/v1/dictionary", authMw, async (req: Request, res: Response) => {
    const schema = z.object({
      pattern: z.string().min(1).max(100),
      replacement: z.string().min(1).max(200),
      isRegex: z.boolean().optional().default(false),
      caseSensitive: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "pattern va replacement kiriting." });
      return;
    }
    const auth = getAuth(req);
    const rec = {
      id: randomUUID(),
      userId: auth.userId,
      ...parsed.data,
      createdAt: new Date().toISOString(),
    };
    await store.saveRule(rec);
    res.status(201).json(rec);
  });

  app.delete("/api/v1/dictionary/:id", authMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const ok = await store.deleteRule(String(req.params.id), auth.userId);
    if (!ok) {
      res.status(404).json({ error: "Topilmadi." });
      return;
    }
    res.json({ ok: true });
  });

  // === API Keys & Audit (har bir foydalanuvchi o'zinikini boshqaradi!) ===
  app.get("/api/v1/keys", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const keys = await store.listApiKeys(auth.userId);
    res.json({
      keys: keys.map(({ keyHash: _hash, ...safe }) => safe),
    });
  });

  app.post("/api/v1/keys", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const name = String(req.body?.name || "ChatGPT / API").trim().slice(0, 60);
    const created = generateApiKey();
    const rec = {
      id: randomUUID(),
      userId: auth.userId,
      name,
      prefix: created.prefix,
      keyHash: created.hash,
      createdAt: new Date().toISOString(),
    };
    await store.saveApiKey(rec);
    res.status(201).json({ id: rec.id, name: rec.name, prefix: rec.prefix, apiKey: created.raw });
  });

  app.delete("/api/v1/keys/:id", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const ok = await store.deleteApiKey(String(req.params.id), auth.userId);
    res.status(ok ? 200 : 404).json({ ok });
  });

  app.get("/api/v1/audit", sessMw, async (req: Request, res: Response) => {
    const auth = getAuth(req);
    const scopeUser = auth.role === "admin" ? undefined : auth.userId;
    res.json({ logs: await store.listAuditLogs(60, scopeUser) });
  });

  // === Signed Audio Streaming ===
  app.get("/api/audio/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const token = typeof req.query.token === "string" ? req.query.token : undefined;
    const validSigned = verifyAudioToken(id, token);
    if (!validSigned) {
      const auth = await new Promise<boolean>((resolve) => {
        requireAuth(store)(
          req,
          { status: () => ({ json: () => resolve(false) }) } as unknown as Response,
          () => resolve(true)
        );
      });
      if (!auth) {
        res.status(401).json({ error: "Audio havola yaroqsiz." });
        return;
      }
    }

    const record = await store.getGeneration(id);
    if (!record) {
      res.status(404).json({ error: "Audio topilmadi." });
      return;
    }

    const buffer = await storage.get(record.storageKey);
    if (!buffer) {
      res.status(404).json({ error: "Audio fayli saqlash joyida topilmadi." });
      return;
    }

    res.setHeader("Content-Type", record.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=604800");
    if (req.query.download === "1") {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ovozlab-${record.id.slice(0, 8)}.${record.format}"`
      );
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), buffer.length - 1) : buffer.length - 1;
        if (start <= end && start < buffer.length) {
          res.status(206);
          res.setHeader("Content-Range", `bytes ${start}-${end}/${buffer.length}`);
          res.setHeader("Content-Length", String(end - start + 1));
          res.end(buffer.subarray(start, end + 1));
          return;
        }
      }
    }

    res.setHeader("Content-Length", String(buffer.length));
    res.end(buffer);
  });

  app.get("/api/voice-ref/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const token = typeof req.query.token === "string" ? req.query.token : undefined;
    if (!verifyAudioToken(`ref:${id}`, token)) {
      res.status(401).json({ error: "Noto‘g‘ri token." });
      return;
    }
    const voice = await store.getCustomVoice(id);
    if (!voice) {
      res.status(404).json({ error: "Topilmadi." });
      return;
    }
    const buf = await storage.get(voice.referenceStorageKey);
    if (!buf) {
      res.status(404).json({ error: "Fayl topilmadi." });
      return;
    }
    res.setHeader("Content-Type", "audio/wav");
    res.end(buf);
  });
}
