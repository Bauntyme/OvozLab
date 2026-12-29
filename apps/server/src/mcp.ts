import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { buildSpeechPlan } from "@ovozlab/uzbek-nlp";
import {
  BUILTIN_VOICES,
  fetchElevenLabsVoices,
  getProviderStatuses,
  synthesizeDialogue,
  synthesizeSpeech,
  type VoiceInfo,
} from "@ovozlab/tts-core";
import { appConfig } from "./config.js";
import { resolveAuth, signAudioToken } from "./auth.js";
import type { AudioStorage } from "./storage.js";
import type { DataStore, GenerationRecord } from "./store.js";

export async function getAllVoices(
  store: DataStore,
  baseUrl: string,
  userId?: string
): Promise<VoiceInfo[]> {
  const customRows = await store.listCustomVoices(userId);
  const customVoices: VoiceInfo[] = customRows.map((c) => ({
    id: c.id,
    provider: "hf_space",
    providerVoiceId: "custom_clone",
    catalog: "navoiy_uz",
    name: `${c.name} (Klon)`,
    gender: c.gender,
    ageLabelUz: c.ageLabelUz,
    styleLabelUz: c.styleLabelUz,
    descriptionUz: c.descriptionUz,
    languages: ["uz", "ru", "en"],
    supportsEmotions: true,
    isCloned: true,
    referenceAudioUrl: `${baseUrl}/api/voice-ref/${c.id}?token=${signAudioToken(`ref:${c.id}`)}`,
  }));

  let elevenVoices: VoiceInfo[] = [];
  if (appConfig.provider.elevenLabsApiKey) {
    try {
      elevenVoices = await fetchElevenLabsVoices(appConfig.provider.elevenLabsApiKey);
    } catch {
      elevenVoices = [];
    }
  }

  return [...customVoices, ...BUILTIN_VOICES, ...elevenVoices];
}

export function buildAudioPublicUrl(baseUrl: string, record: GenerationRecord): string {
  if (record.publicUrl) return record.publicUrl;
  const token = signAudioToken(record.id);
  return `${baseUrl}/api/audio/${record.id}?token=${token}`;
}

export async function runAndPersistSynthesis(params: {
  store: DataStore;
  storage: AudioStorage;
  baseUrl: string;
  userId: string;
  source: "web" | "mcp" | "api";
  actor: string;
  text: string;
  voiceId: string;
  provider?: "auto" | "gapiring" | "hf_space" | "kittentts" | "elevenlabs";
  model?: string;
  emotion?:
    | "neutral"
    | "warm"
    | "happy"
    | "calm"
    | "sad"
    | "serious"
    | "whisper"
    | "excited"
    | "surprised"
    | "laughs"
    | "angry";
  speed?: number;
  stability?: number;
  similarityBoost?: number;
  format?: "mp3" | "wav" | "ogg";
  normalizeText?: boolean;
  scriptMode?: "auto" | "latin" | "cyrillic";
  pauseScale?: number;
}) {
  const [voices, rules] = await Promise.all([
    getAllVoices(params.store, params.baseUrl, params.userId),
    params.store.listRules(params.userId),
  ]);

  const customRules = rules.map((r) => ({
    pattern: r.pattern,
    replacement: r.replacement,
    isRegex: r.isRegex,
    caseSensitive: r.caseSensitive,
  }));

  const res = await synthesizeSpeech(
    {
      text: params.text,
      voiceId: params.voiceId,
      provider: params.provider,
      model: params.model,
      emotion: params.emotion,
      speed: params.speed,
      stability: params.stability,
      similarityBoost: params.similarityBoost,
      format: params.format,
      normalizeText: params.normalizeText,
      scriptMode: params.scriptMode,
      pauseScale: params.pauseScale,
      customRules,
    },
    appConfig.provider,
    voices
  );

  const id = randomUUID();
  const storageKey = `audio/${id}.${res.format}`;
  const stored = await params.storage.put(storageKey, res.audioBuffer, res.mimeType);

  const record: GenerationRecord = {
    id,
    userId: params.userId,
    rawText: params.text,
    normalizedText: res.normalizedText,
    voiceId: res.voiceId,
    voiceName: res.voiceName,
    providerUsed: res.providerUsed,
    modelUsed: res.modelUsed,
    format: res.format,
    mimeType: res.mimeType,
    durationMs: res.durationMs,
    charCount: res.charCount,
    chunkCount: res.chunkCount,
    cacheKey: res.cacheKey,
    storageKey,
    publicUrl: stored.publicUrl,
    source: params.source,
    fallbackUsed: res.fallbackUsed,
    createdAt: new Date().toISOString(),
  };

  await params.store.saveGeneration(record);
  await params.store.addAuditLog({
    id: randomUUID(),
    userId: params.userId,
    source: params.source,
    action: "synthesize_speech",
    detail: `${res.voiceName} (${res.providerUsed}) • ${res.charCount} belgi • ${Math.round(res.durationMs / 100) / 10}s`,
    actor: params.actor,
    createdAt: record.createdAt,
  });

  return {
    record,
    audioUrl: buildAudioPublicUrl(params.baseUrl, record),
    fallbackReason: res.fallbackReason,
  };
}

function getBaseUrl(req: Request): string {
  if (process.env.PUBLIC_BASE_URL?.trim()) return appConfig.publicBaseUrl;
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0] || req.protocol || "http";
  return `${proto}://${req.headers.host || `localhost:${appConfig.port}`}`;
}

export function createOvozLabMcpServer(
  store: DataStore,
  storage: AudioStorage,
  baseUrl: string,
  userId: string,
  actor: string
): McpServer {
  const server = new McpServer({
    name: "ovozlab-uzbek-tts",
    version: "1.0.0",
  });

  server.tool(
    "list_voices",
    "OvozLab ovozlarini 3 ta alohida katalog bo'yicha qaytaradi: gapiring_uz (o'zbekcha 24/7 CPU — jiddiy diktor gp-m1-news, gp-m1-book, gp-f1-news...), navoiy_uz (o'zbekcha GPU — hf-nilufar, hf-sevara, hf-davron, hf-umid) va kittentts (boshqa tillar: EN, RU, TR, AR, FR, IT, NL — kt-*).",
    {
      gender: z.enum(["female", "male"]).optional().describe("female = qiz bola/ayol, male = o'g'il bola/erkak"),
      provider: z.enum(["gapiring", "hf_space", "kittentts", "elevenlabs"]).optional(),
      catalog: z.enum(["gapiring_uz", "navoiy_uz", "kittentts", "elevenlabs"]).optional(),
      language: z.string().optional().describe("Masalan: uz, en, ru, tr, ar, fr, it, nl"),
    },
    async ({ gender, provider, catalog, language }) => {
      let voices = await getAllVoices(store, baseUrl, userId);
      if (gender) voices = voices.filter((v) => v.gender === gender);
      if (provider) voices = voices.filter((v) => v.provider === provider);
      if (catalog) voices = voices.filter((v) => v.catalog === catalog);
      if (language) {
        const l = language.trim().toLowerCase();
        voices = voices.filter((v) => v.languages.includes(l));
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              voices.map((v) => ({
                id: v.id,
                name: v.name,
                gender: v.gender,
                provider: v.provider,
                catalog: v.catalog,
                languages: v.languages,
                style: v.styleLabelUz,
                description: v.descriptionUz,
                supportsEmotions: v.supportsEmotions,
                isCloned: v.isCloned,
              })),
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "normalize_uzbek_text",
    "Murakkab o'zbekcha matnni (Kirill/Lotin, sonlar, sanalar, valyuta, qisqartmalar) ovozga tayyorlab ko'rsatadi.",
    {
      text: z.string().min(1),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
    },
    async ({ text, scriptMode }) => {
      const rules = await store.listRules(userId);
      const plan = buildSpeechPlan(text, {
        scriptMode,
        customRules: rules.map((r) => ({
          pattern: r.pattern,
          replacement: r.replacement,
          isRegex: r.isRegex,
          caseSensitive: r.caseSensitive,
        })),
      });
      return {
        content: [{ type: "text", text: JSON.stringify(plan, null, 2) }],
      };
    }
  );

  server.tool(
    "synthesize_speech",
    "Matnni tiniq audio faylga aylantiradi. 3 ta alohida katalog: 1) O'zbekcha 24/7 jiddiy/diktor uchun Gapiring v2 (provider='gapiring': gp-m1-news, gp-m1-book, gp-m1-article, gp-f1-news, gp-f1-book...); 2) O'zbekcha GPU/klon uchun Navoiy TTS (provider='hf_space': hf-nilufar, hf-sevara, hf-davron, hf-umid); 3) Boshqa tillar (EN/RU/TR/AR/FR/IT/NL) uchun KittenTTS 2 (provider='kittentts': kt-*).",
    {
      text: z.string().min(1).max(50000),
      voiceId: z.string().optional().default("gp-m1-news"),
      provider: z.enum(["auto", "gapiring", "hf_space", "kittentts", "elevenlabs"]).optional().default("auto"),
      model: z.string().optional(),
      emotion: z
        .enum(["neutral", "warm", "happy", "calm", "sad", "serious", "whisper", "excited", "surprised", "laughs", "angry"])
        .optional()
        .default("warm"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
    },
    async (args) => {
      const out = await runAndPersistSynthesis({
        store,
        storage,
        baseUrl,
        userId,
        source: "mcp",
        actor,
        ...args,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                id: out.record.id,
                audioUrl: out.audioUrl,
                voiceName: out.record.voiceName,
                durationSec: Math.round(out.record.durationMs / 100) / 10,
                format: out.record.format,
                providerUsed: out.record.providerUsed,
                modelUsed: out.record.modelUsed,
                charCount: out.record.charCount,
                fallbackUsed: out.record.fallbackUsed,
                normalizedText: out.record.normalizedText,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "synthesize_dialogue",
    "Bir nechta diktor (masalan, qiz bola hf-nilufar + o'g'il bola hf-davron) ishtirokidagi dialog yoki podkastni bitta tiniq audio faylga birlashtiradi. Doim Navoiy TTS GPU (provider='hf_space') ishlating.",
    {
      lines: z
        .array(
          z.object({
            speaker: z.string().optional(),
            voiceId: z.string(),
            text: z.string().min(1),
            emotion: z
              .enum(["neutral", "warm", "happy", "calm", "sad", "serious", "whisper", "excited", "surprised", "laughs", "angry"])
              .optional(),
            pauseAfterMs: z.number().int().min(100).max(3000).optional(),
          })
        )
        .min(1)
        .max(40),
      provider: z.enum(["auto", "gapiring", "hf_space", "kittentts", "elevenlabs"]).optional().default("auto"),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
    },
    async ({ lines, provider, format, speed }) => {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, baseUrl, userId),
        store.listRules(userId),
      ]);
      const res = await synthesizeDialogue(
        {
          lines,
          provider,
          format,
          speed,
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
      const storageKey = `audio/${id}.${res.format}`;
      const stored = await storage.put(storageKey, res.audioBuffer, res.mimeType);
      const record: GenerationRecord = {
        id,
        userId,
        rawText: lines.map((l) => `${l.speaker || l.voiceId}: ${l.text}`).join("\n"),
        normalizedText: res.normalizedText,
        voiceId: "dialogue",
        voiceName: res.voiceName,
        providerUsed: res.providerUsed,
        modelUsed: res.modelUsed,
        format: res.format,
        mimeType: res.mimeType,
        durationMs: res.durationMs,
        charCount: res.charCount,
        chunkCount: res.chunkCount,
        cacheKey: res.cacheKey,
        storageKey,
        publicUrl: stored.publicUrl,
        source: "mcp",
        fallbackUsed: res.fallbackUsed,
        createdAt: new Date().toISOString(),
      };
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId,
        source: "mcp",
        action: "synthesize_dialogue",
        detail: `${lines.length} qator • ${Math.round(res.durationMs / 100) / 10}s`,
        actor,
        createdAt: record.createdAt,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                id: record.id,
                audioUrl: buildAudioPublicUrl(baseUrl, record),
                durationSec: Math.round(record.durationMs / 100) / 10,
                format: record.format,
                providerUsed: record.providerUsed,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "list_generations",
    "Oxirgi yaratilgan o'zbekcha audiolar ro'yxatini qaytaradi.",
    { limit: z.number().int().min(1).max(50).optional().default(10) },
    async ({ limit }) => {
      const items = await store.listGenerations(limit, undefined, userId);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              items.map((r) => ({
                id: r.id,
                audioUrl: buildAudioPublicUrl(baseUrl, r),
                voiceName: r.voiceName,
                durationSec: Math.round(r.durationMs / 100) / 10,
                previewText: r.rawText.slice(0, 120),
                createdAt: r.createdAt,
              })),
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "get_generation",
    "ID bo'yicha yaratilgan audio havolasi va tafsilotlarini qaytaradi.",
    { id: z.string().min(1) },
    async ({ id }) => {
      const rec = await store.getGeneration(id);
      if (!rec || (rec.userId && rec.userId !== userId)) {
        return { content: [{ type: "text", text: "Audio topilmadi." }], isError: true };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { ...rec, audioUrl: buildAudioPublicUrl(baseUrl, rec) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "manage_pronunciation_rule",
    "O'zbekcha talaffuz lug'atini boshqarish (list / add / delete).",
    {
      action: z.enum(["list", "add", "delete"]),
      pattern: z.string().optional(),
      replacement: z.string().optional(),
      id: z.string().optional(),
    },
    async ({ action, pattern, replacement, id }) => {
      if (action === "list") {
        return {
          content: [{ type: "text", text: JSON.stringify(await store.listRules(userId), null, 2) }],
        };
      }
      if (action === "add") {
        if (!pattern || !replacement) {
          return { content: [{ type: "text", text: "pattern va replacement kerak." }], isError: true };
        }
        const rec = {
          id: randomUUID(),
          userId,
          pattern,
          replacement,
          isRegex: false,
          caseSensitive: false,
          createdAt: new Date().toISOString(),
        };
        await store.saveRule(rec);
        return { content: [{ type: "text", text: JSON.stringify(rec, null, 2) }] };
      }
      if (!id) return { content: [{ type: "text", text: "id kerak." }], isError: true };
      const ok = await store.deleteRule(id, userId);
      return { content: [{ type: "text", text: ok ? "O'chirildi." : "Topilmadi." }] };
    }
  );

  server.tool(
    "provider_health",
    "Ulangan TTS provayderlar (Gapiring v2 CPU, Navoiy TTS GPU, KittenTTS 2, ElevenLabs) holatini ko'rsatadi.",
    {},
    async () => {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                providers: getProviderStatuses(appConfig.provider),
                database: store.mode,
                storage: storage.mode,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.resource("voices-catalog", "voices://catalog", async (uri) => {
    const voices = await getAllVoices(store, baseUrl, userId);
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(voices, null, 2) }],
    };
  });

  server.resource("uzbek-dictionary", "dictionary://uzbek", async (uri) => {
    const rules = await store.listRules(userId);
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(rules, null, 2) }],
    };
  });

  server.prompt(
    "uzbek_podcast_script",
    "Qiz bola va o'g'il bola ovozlarida o'zbekcha podkast dialog tayyorlash shabloni",
    { topic: z.string() },
    ({ topic }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `"${topic}" mavzusida 6–8 qatorli qiziqarli o'zbekcha podkast dialogi yozib ber va uni OvozLab synthesize_dialogue tool orqali provider='hf_space' bilan qiz bola (hf-nilufar yoki hf-sevara) va erkak (hf-davron yoki hf-umid) ovozlarida audio qilib yarat.`,
          },
        },
      ],
    })
  );

  return server;
}

export function registerMcpEndpoint(app: Express, store: DataStore, storage: AudioStorage): void {
  app.all("/mcp", async (req: Request, res: Response) => {
    const baseUrl = getBaseUrl(req);
    const auth = await resolveAuth(req, store);

    if (!auth) {
      res.setHeader(
        "WWW-Authenticate",
        `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`
      );
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Unauthorized. OAuth 2.1 yoki Bearer API kalit (ovz_live_...) yuboring.",
        },
        id: null,
      });
      return;
    }

    if (req.method === "DELETE") {
      res.status(200).json({ ok: true });
      return;
    }

    try {
      const server = createOvozLabMcpServer(store, storage, baseUrl, auth.userId, auth.actor);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on("close", () => {
        transport.close().catch(() => undefined);
        server.close().catch(() => undefined);
      });

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message },
          id: null,
        });
      }
    }
  });
}
