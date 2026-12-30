import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  AVAILABLE_AUDIO_TAGS,
  EMOTION_CATALOG,
  buildSpeechPlan,
  resolveEmotion,
  type EmotionKey,
} from "@ovozlab/uzbek-nlp";
import {
  BUILTIN_VOICES,
  computeCacheKey,
  fetchElevenLabsVoices,
  getProviderStatuses,
  resolveProvider,
  resolveVoiceById,
  synthesizeDialogue,
  synthesizeSpeech,
  translateTagsForGapiring,
  type VoiceInfo,
} from "@ovozlab/tts-core";
import { appConfig } from "./config.js";
import { resolveAuth, signAudioToken } from "./auth.js";
import {
  MEME_MOODS,
  browseOrSearchMemes,
  buildMemeTimeline,
  hasMemeTags,
  injectAutoMemesIntoText,
  parseInlineMemeSegments,
  suggestMemesForText,
  synthesizeWithMemes,
  type MixedSegmentInput,
  type UsedMemeInfo,
} from "./memes.js";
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

const EMOTION_INPUT_SCHEMA = z
  .string()
  .optional()
  .describe(
    "Hissiyot/drama rejimi. Drama & kino: drama, suspense (sirli), heartbroken (tragik/yurakdan), heroic (qahramonona/epik), monologue, romantic, storyteller (ertak/hikoya), fearful (qo'rqinchli), sceptical (shubhali). Asosiy: warm, happy, calm, serious, empathetic, persuasive, excited, whisper, neutral. Jonli: laughs, joking, curious, grateful, surprised, worried, sad, tired, confused, hurried, irritated, angry, elderly. O'zbekcha nomlar ham ishlaydi ('dramalik', 'kino', 'tragik', 'sirli', 'romantik')."
  );

export async function runAndPersistSynthesis(params: {
  store: DataStore;
  storage: AudioStorage;
  baseUrl: string;
  userId: string;
  source: "web" | "mcp" | "api";
  actor: string;
  text: string;
  voiceId: string;
  provider?: "auto" | "gapiring" | "hf_space" | "elevenlabs";
  model?: string;
  emotion?: EmotionKey;
  speed?: number;
  naturalPauses?: boolean;
  normalizeStyle?: "literary" | "conversational";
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

  // === Agar matnda [mem: ...] / [meme: ...] / [sfx: ...] teglar bo'lsa — TTS + MyInstants mem aralash sintez ===
  if (hasMemeTags(params.text)) {
    const segments = parseInlineMemeSegments(params.text);
    const mixed = await synthesizeWithMemes({
      segments,
      defaultVoiceId: params.voiceId,
      provider: params.provider,
      model: params.model,
      emotion: params.emotion,
      speed: params.speed,
      naturalPauses: params.naturalPauses,
      normalizeStyle: params.normalizeStyle,
      format: params.format,
      normalizeText: params.normalizeText,
      scriptMode: params.scriptMode,
      pauseScale: params.pauseScale,
      customRules,
      config: appConfig.provider,
      availableVoices: voices,
    });
    const id = randomUUID();
    const storageKey = `audio/${id}.${mixed.format}`;
    const stored = await params.storage.put(storageKey, mixed.audioBuffer, mixed.mimeType);
    const record: GenerationRecord = {
      id,
      userId: params.userId,
      rawText: params.text,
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
      source: params.source,
      fallbackUsed: mixed.fallbackUsed,
      createdAt: new Date().toISOString(),
    };
    await params.store.saveGeneration(record);
    await params.store.addAuditLog({
      id: randomUUID(),
      userId: params.userId,
      source: params.source,
      action: "synthesize_with_memes",
      detail: `${mixed.voiceName} • ${mixed.usedMemes.length} mem • ${Math.round(record.durationMs / 100) / 10}s`,
      actor: params.actor,
      createdAt: record.createdAt,
    });
    return {
      record,
      catalog: voices.find((v) => v.id === mixed.voiceId)?.catalog,
      fromCache: false,
      audioUrl: buildAudioPublicUrl(params.baseUrl, record),
      fallbackReason: undefined,
      usedMemes: mixed.usedMemes.map((m) => ({
        query: m.query,
        title: m.title,
        moods: m.moods,
        durationMs: m.durationMs,
        autoSelected: m.autoSelected,
        source: m.source,
        license: m.license,
      })) as unknown as UsedMemeInfo[],
    };
  }

  // === Tezkor kesh tekshiruvi (bir xil so'rov ~20 ms ichida qaytadi!) ===
  if (params.text.trim()) {
    try {
      const voice = resolveVoiceById(voices, params.voiceId);
      const targetProvider = resolveProvider(params.provider, voice, appConfig.provider);
      if (targetProvider === "gapiring") {
        const gpVoice =
          voice.provider === "gapiring"
            ? voice
            : voices.find((v) => v.provider === "gapiring" && v.gender === voice.gender) ??
              voices.find((v) => v.provider === "gapiring") ??
              voice;
        let ruleText = params.text.trim();
        for (const r of customRules) {
          if (!r.pattern) continue;
          try {
            const rx = r.isRegex
              ? new RegExp(r.pattern, r.caseSensitive ? "g" : "gi")
              : new RegExp(r.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), r.caseSensitive ? "g" : "gi");
            ruleText = ruleText.replace(rx, r.replacement);
          } catch {
            // ignore bad regex
          }
        }
        const prepared = translateTagsForGapiring(ruleText, params.emotion);
        const fastKey = computeCacheKey({
          text: prepared,
          voiceId: gpVoice.id,
          provider: "gapiring",
          emotion: params.emotion,
          speed: Math.max(0.7, Math.min(1.3, params.speed ?? 1.0)),
          naturalPauses: params.naturalPauses,
          normalizeStyle: params.normalizeStyle,
          format: params.format ?? "mp3",
          normalizeText: params.normalizeText,
        });
        const cached = await params.store.findGenerationByCacheKey(fastKey);
        if (cached && cached.userId === params.userId) {
          const buf = await params.storage.get(cached.storageKey);
          if (buf && buf.length > 0) {
            return {
              record: cached,
              catalog: gpVoice.catalog,
              fromCache: true,
              audioUrl: buildAudioPublicUrl(params.baseUrl, cached),
              fallbackReason: undefined,
            };
          }
        }
      }
    } catch {
      // Cache lookup failed — proceed with normal synthesis
    }
  }

  const res = await synthesizeSpeech(
    {
      text: params.text,
      voiceId: params.voiceId,
      provider: params.provider,
      model: params.model,
      emotion: params.emotion,
      speed: params.speed,
      naturalPauses: params.naturalPauses,
      normalizeStyle: params.normalizeStyle,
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

  const resolvedCatalog = voices.find((v) => v.id === res.voiceId)?.catalog;
  return {
    record,
    catalog: resolvedCatalog,
    fromCache: false,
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
  const server = new McpServer(
    {
      name: "ovozlab-uzbek-tts",
      version: "1.4.0",
    },
    {
      instructions: [
        "OvozLab — 2 ta ALOHIDA o'zbekcha TTS katalogga ega:",
        "1) Gapiring v2 (catalog='gapiring_uz', provider='gapiring', 24/7 CPU — doim tayyor):",
        "   Erkak: Akmal (gp-m1-news), Temur (gp-m1-book), Javohir (gp-m1-article), Bekzod (gp-m1-formal), Otabek (gp-m1-calm).",
        "   Ayol: Laylo (gp-f1-news), Kamola (gp-f1-book), Shahnoza (gp-f1-warm), Ziyoda (gp-f1-tale), Dilnoza (gp-f1-formal).",
        "2) Navoiy TTS (catalog='navoiy_uz', provider='hf_space', GPU):",
        "   Ayol: Nilufar (hf-nilufar), Sevara (hf-sevara).",
        "   Erkak: Davron (hf-davron), Umid (hf-umid).",
        "",
        "QAT'IY YO'NALTIRISH QOIDALARI:",
        "- Foydalanuvchi 'Gapiring' (yoki Akmal/Temur/Javohir/Bekzod/Otabek/Laylo/Kamola/Shahnoza/Ziyoda/Dilnoza) desa → faqat gp-* voiceId ishlating.",
        "- Foydalanuvchi 'Navoiy' (yoki Nilufar/Sevara/Davron/Umid) desa → faqat hf-* voiceId ishlating.",
        "- Har doim provider='auto' yuboring: server voiceId ga qarab qat'iy o'z dvigatelini tanlaydi va bir katalogni boshqasiga almashtirib yubormaydi.",
        "- ARALASH (MIX) DIALOG: agar bitta dialogda turli katalog ovozlari so'ralsa (masalan, erkak Umid = hf-umid [Navoiy] + ayol Laylo/Gapiring = gp-f1-news [Gapiring]), synthesize_dialogue tool'ini provider='auto' bilan chaqirib, har bir qatorga o'z voiceId sini yozing. Server har bir qatorni o'z dvigatelida sintez qilib bitta audio faylga birlashtiradi.",
        "- Javobda audio havola bilan birga qaysi ovoz qaysi dvigatelda (Gapiring / Navoiy) yaratilganini lineDetails/providersUsed asosida qisqa ko'rsating.",
        "",
        "DRAMA & HISSIYOT QOIDALARI (31 TA OHANG):",
        "- Foydalanuvchi 'dramalik', 'drama', 'kino', 'tragediya', 'treyler', 'hikoya', 'ertak', 'qo'rqinchli', 'romantik', 'monolog' desa → emotion parametriga mos rejimni qo'ying: drama, suspense, heartbroken, heroic, monologue, romantic, storyteller, fearful, sceptical!",
        "- Dramatik matnda tabiiy [nafas], [xo‘rsinib], [kulib], [pauza: 0.8s] teglarini ham ishlating (Gapiring v2 bularni haqiqiy event simvollarga o'giradi).",
        "- Dialogda har bir qatorga alohida emotion bering (masalan, qator 1: 'angry', qator 2: 'heartbroken', hikoyachi: 'drama').",
        "- Barcha mavjud hissiyotlarni ko'rish uchun list_emotions tool'ini chaqiring.",
        "",
        "MEMLAR (OVOZLAB MEMLAR KATALOGI):",
        "- Agar foydalanuvchi ANIQ mem nomini aytsa (masalan: 'vine boom qo'y', 'Dexter meme qo'sh', 'oxiriga bruh qo'sh', 'sad violin', 'metal pipe', 'emotional damage') → avval search_memes bilan aniq memni tekshirishingiz yoki to'g'ridan-to'g'ri synthesize_with_memes tool'ida segments yoki [mem: Dexter meme] yozishingiz mumkin.",
        "- Agar foydalanuvchi 'o'zing mem qo'y mos joyiga' / 'mos memlar bilan qil' desa → suggest_memes_for_text bilan matn uchun eng mos memlarni toping YOKI synthesize_with_memes tool'ini autoPlace=true (yoki matn ichiga [mem: shock], [mem: kulgi], [mem: fail], [mem: sad], [mem: drama], [mem: auto] qo'yib) chaqiring! Odatda qisqa video uchun 1–3 ta eng mos mem yetarli — har gapga qo'yib yubormang.",
        "- Video/ovoz senariysida istalgan joyga memni qo'shish uchun synthesize_with_memes segments massividan foydalaning: [{type:'speech', text:'...', voiceId:'gp-m1-news'}, {type:'meme', query:'vine boom'}, {type:'speech', text:'...'}].",
        "- Shuningdek oddiy synthesize_speech ichida ham [mem: Dexter meme] yoki [mem: auto] teglar ishlaydi.",
        "- OVOZLAB ORIGINAL SFX (100% OVOZLAB'NIKI, CC0 / ROYALTY-FREE, OFFLAYN): Whoosh (ovz-whoosh), Whoosh Fast (ovz-whoosh-fast), Cinematic Boom (ovz-boom), Suspense Riser (ovz-riser), Clean Pop (ovz-pop), Bell Ding (ovz-ding), Success Chime (ovz-chime), Digital Glitch (ovz-glitch), Punchy Thud (ovz-thud), Wrong Buzzer (ovz-fail-buzz), Sad Wah-Wah (ovz-sad-horn), Heartbeat (ovz-heartbeat), Alert Beep (ovz-alarm), UI Click (ovz-click), Camera Shutter (ovz-shutter). Bular to'liq OvozLab'ning o'zi yaratgan (source='ovozlab_original_sfx', license='CC0 / OvozLab Original') — mualliflik huquqi muammosiz!",
        "- Boshqa mashhur uchinchi tomon mem ovozlari ('Dexter meme', 'vine boom', 'bruh', 'sad violin') ham search_memes da bor, lekin ular source='third_party_sfx_catalog' — ular uchun OvozLab mualliflik huquqiga egalik qilmaydi, buni halol ayting!",
        "- Ko'p memli video uchun (masalan 3.2s da vine boom, 11.5s da bruh, 24.4s da boshqa mem): `build_meme_timeline` tool'ini 1 MARTA chaqirib, barcha memlarni aniq taym-kodga (`startSec`) qo'yilgan BITTA `00:00` sinxron MP3 trek qilib bering — foydalanuvchi 10 ta faylni bittalab yuklab yurmaydi, 1 ta fayl yuklab videoga tashlaydi!",
        "- Oddiy ovoz + mem birlashtirish uchun `synthesize_with_memes` (yoki `synthesize_speech` ichida `[mem: ...]`) tool'ini chaqiring va qaytgan `audioUrl` havolasini foydalanuvchiga bering.",
        "- Agar foydalanuvchi yuklagan videoga memni aynan ChatGPT ichidagi muhitda qo'yish kerak bo'lsa va sandbox internetga chiqa olmasa, bitta tayyor `build_meme_timeline` (barcha taym-kodlar bilan bitta MP3) havolasini berib, foydalanuvchiga shu 1 ta faylni chatga tashlash yoki CapCut/Premiere'da 00:00 dan qo'yish yetarli ekanini qisqa tushuntiring.",
        "- Javobda audio havola bilan birga qaysi memlar (usedMemes) qaysi joyga qo'shilganini ham qisqa ko'rsating.",
      ].join("\n"),
    }
  );

  server.tool(
    "list_emotions",
    "OvozLab qo'llab-quvvatlaydigan 31 ta hissiyot va drama/kino rejimlarini (drama, suspense, heartbroken, heroic, monologue, romantic, storyteller, fearful, sceptical...) hamda native teglarni ([nafas], [xo‘rsinib], [kulib], [pauza]) qaytaradi.",
    { group: z.enum(["drama", "core", "human"]).optional() },
    async ({ group }) => {
      const emotions = group ? EMOTION_CATALOG.filter((e) => e.group === group) : EMOTION_CATALOG;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ emotions, audioTags: AVAILABLE_AUDIO_TAGS }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "list_voices",
    "OvozLab ovozlarini 2 ta alohida o'zbekcha katalog bo'yicha qaytaradi: gapiring_uz (24/7 CPU — jiddiy diktor gp-m1-news, gp-m1-book, gp-f1-news...) va navoiy_uz (GPU — hf-nilufar, hf-sevara, hf-davron, hf-umid + klon).",
    {
      gender: z.enum(["female", "male"]).optional().describe("female = qiz bola/ayol, male = o'g'il bola/erkak"),
      provider: z.enum(["gapiring", "hf_space", "elevenlabs"]).optional(),
      catalog: z.enum(["gapiring_uz", "navoiy_uz", "elevenlabs"]).optional(),
      language: z.string().optional().describe("Masalan: uz"),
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
    "O'zbekcha matnni audio faylga aylantiradi ([mem: vine boom], [mem: Dexter meme], [mem: auto] mem teglarini ham qo'llab-quvvatlaydi). 2 ta alohida katalog: 1) Gapiring v2 (24/7 CPU): gp-m1-news (Akmal), gp-m1-book (Temur), gp-m1-article (Javohir), gp-m1-formal (Bekzod), gp-m1-calm (Otabek), gp-f1-news (Laylo), gp-f1-book (Kamola), gp-f1-warm (Shahnoza), gp-f1-tale (Ziyoda), gp-f1-formal (Dilnoza); 2) Navoiy TTS (GPU): hf-nilufar (Nilufar), hf-sevara (Sevara), hf-davron (Davron), hf-umid (Umid). voiceId ga ID, ovoz ismi ('Umid', 'Nilufar', 'Laylo') yoki katalog nomi ('gapiring', 'gapiring-female', 'navoiy', 'navoiy-male') yozish mumkin; doim provider='auto' qoldiring.",
    {
      text: z.string().min(1).max(50000),
      voiceId: z
        .string()
        .optional()
        .default("gp-m1-news")
        .describe("Aniq ID (gp-*, hf-*), ovoz ismi ('Umid', 'Nilufar', 'Akmal', 'Laylo') yoki alias ('gapiring', 'gapiring-female', 'navoiy', 'navoiy-male')."),
      provider: z
        .enum(["auto", "gapiring", "hf_space", "elevenlabs"])
        .optional()
        .default("auto")
        .describe("Tavsiya: 'auto' — voiceId qaysi katalogga tegishli bo'lsa o'sha dvigatel qat'iy ishlatiladi."),
      model: z.string().optional(),
      emotion: EMOTION_INPUT_SCHEMA.default("neutral"),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      naturalPauses: z.boolean().optional().default(false),
      normalizeStyle: z.enum(["literary", "conversational"]).optional().default("literary"),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      scriptMode: z.enum(["auto", "latin", "cyrillic"]).optional().default("auto"),
    },
    async (args) => {
      const resolvedEmotion = resolveEmotion(args.emotion) ?? "neutral";
      const out = await runAndPersistSynthesis({
        store,
        storage,
        baseUrl,
        userId,
        source: "mcp",
        actor,
        ...args,
        emotion: resolvedEmotion,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                id: out.record.id,
                audioUrl: out.audioUrl,
                voiceId: out.record.voiceId,
                voiceName: out.record.voiceName,
                catalog: out.catalog,
                emotionUsed: resolvedEmotion,
                fromCache: out.fromCache,
                durationSec: Math.round(out.record.durationMs / 100) / 10,
                format: out.record.format,
                providerUsed: out.record.providerUsed,
                modelUsed: out.record.modelUsed,
                charCount: out.record.charCount,
                fallbackUsed: out.record.fallbackUsed,
                usedMemes: "usedMemes" in out ? out.usedMemes : undefined,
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
    "Bir nechta ovoz ishtirokidagi dialog yoki podkastni bitta audio faylga birlashtiradi. Aralash (mix) dialog to'liq qo'llab-quvvatlanadi: masalan, bir qator Navoiy TTS GPU ('hf-umid' / 'Umid' / 'hf-nilufar' / 'Nilufar'), boshqa qator Gapiring v2 CPU ('gp-f1-news' / 'Laylo' / 'gapiring-female' / 'gp-m1-news' / 'Akmal'). Har bir qator o'z katalogidagi dvigatelda yaratiladi — doim provider='auto' ishlating!",
    {
      lines: z
        .array(
          z.object({
            speaker: z.string().optional(),
            voiceId: z
              .string()
              .describe("Har qator uchun alohida ovoz: 'hf-umid'/'Umid', 'hf-nilufar'/'Nilufar', 'gp-f1-news'/'Laylo'/'gapiring-female', 'gp-m1-news'/'Akmal'/'gapiring' va h.k."),
            provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional(),
            text: z.string().min(1),
            emotion: EMOTION_INPUT_SCHEMA,
            pauseAfterMs: z.number().int().min(100).max(3000).optional(),
          })
        )
        .min(1)
        .max(40),
      provider: z
        .enum(["auto", "gapiring", "hf_space", "elevenlabs"])
        .optional()
        .default("auto")
        .describe("Tavsiya: 'auto' — har bir qator o'z voiceId dvigatelida sintez qilinadi (mix dialog uchun majburiy)."),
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
          lines: lines.map((l) => ({
            ...l,
            emotion: resolveEmotion(l.emotion),
          })),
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
      const providersUsed = res.providersUsed ?? [res.providerUsed];
      const isMixed = providersUsed.length > 1;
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
        detail: `${lines.length} qator (${providersUsed.join(" + ")}) • ${Math.round(res.durationMs / 100) / 10}s`,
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
                providerUsed: isMixed ? "mixed" : record.providerUsed,
                providersUsed,
                modelUsed: record.modelUsed,
                lineDetails: res.lineDetails,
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
    "search_memes",
    "OvozLab Memlar katalogidan jonli mem ovozlarni qidiradi yoki trend ro'yxatini qaytaradi. Foydalanuvchi aniq mem nomini aytsa ('dexter', 'vine boom', 'bruh', 'sad violin', 'emotional damage') yoki kategoriya so'rasa ('shok', 'kulgi', 'fail', 'drama', 'sirli', 'galaba', 'cringe') shu tool ishlatiladi. Memni audio qilib olish yoki nutqqa qo'shish uchun tashqi saytga kirmang — qaytgan inlineTag ni synthesize_with_memes ga bering (server o'zi yuklab birlashtiradi).",
    {
      query: z.string().optional().describe("Aniq mem nomi yoki kalit so'z (masalan: 'vine boom', 'bruh', 'sad violin'). Bo'sh bo'lsa trend ro'yxati."),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
      mood: z
        .enum(["shock", "laugh", "fail", "sad", "victory", "drama", "suspense", "cringe", "angry", "effect"])
        .optional(),
      page: z.number().int().min(1).max(30).optional().default(1),
      limit: z.number().int().min(1).max(40).optional().default(15),
    },
    async ({ query, region, mood, page, limit }) => {
      const res = await browseOrSearchMemes({ query, region, mood, page, limit });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                source: res.source,
                licenseNote: "source='ovozlab_original_sfx' bo'lgan effektlar 100% OvozLab'ning o'zi (CC0 / royalty-free). source='third_party_sfx_catalog' uchinchi tomon effektlari bo'lib, OvozLab ularga egalik qilmaydi.",
                region: res.region,
                page: res.page,
                hasMore: res.hasMore,
                note: "Ovoz + mem uchun synthesize_with_memes, ko'p memni aniq taym-kodlarda BITTA MP3 trek qilish uchun build_meme_timeline chaqiring.",
                moods: MEME_MOODS.map((m) => ({ id: m.id, labelUz: m.labelUz })),
                items: res.items.map((it) => ({
                  id: it.slug,
                  title: it.title,
                  source: it.source,
                  license: it.license,
                  moods: it.moods,
                  inlineTag: `[mem: ${it.title}]`,
                })),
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
    "suggest_memes_for_text",
    "Berilgan o'zbekcha matn/video senariysini tahlil qilib, qaysi gapdan keyin qaysi mem ovozi eng mos tushishini tavsiya qiladi ('o'zing mos joyiga mem qo'y' so'rovlari uchun).",
    {
      text: z.string().min(1).max(10000),
      maxMemes: z.number().int().min(1).max(6).optional().default(3),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    },
    async ({ text, maxMemes, region }) => {
      const suggestions = await suggestMemesForText(text, maxMemes, region);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                suggestions: suggestions.map((s) => ({
                  sentenceIndex: s.sentenceIndex,
                  sentence: s.sentence,
                  mood: s.mood,
                  moodLabelUz: s.moodLabelUz,
                  reasonUz: s.reasonUz,
                  suggestedTag: s.suggestedTag,
                  memeTitle: s.meme.title,
                })),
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
    "synthesize_with_memes",
    "O'zbekcha ovoz (Gapiring yoki Navoiy) bilan Memlar katalogidagi ovozlarni BITTA tiniq audio faylga birlashtiradi! Barcha yuklab olish va montaj OvozLab serverida bajariladi (tashqi saytdan o'zingiz yuklab olmang!). 3 usulda ishlaydi: 1) text ichiga [mem: vine boom] / [mem: Dexter meme] / [mem: bruh] / [mem: kulgi] / [mem: auto] qo'ying; 2) autoPlace=true bering — server o'zi mos joylarga mos memlarni joylaydi; 3) segments massivida nutq va mem ketma-ketligini aniq belgilang. Faqat mem ovozining o'zi kerak bo'lsa ham text='[mem: Dexter meme]' yuboring — tayyor OvozLab MP3 havolasini qaytaradi!",
    {
      text: z.string().min(1).max(30000).optional(),
      segments: z
        .array(
          z.object({
            type: z.enum(["speech", "meme"]).describe("'speech' (ovoz) yoki 'meme' (mem ovozi)"),
            text: z.string().optional().describe("type='speech' bo'lganda o'qiladigan matn"),
            query: z.string().optional().describe("type='meme' bo'lganda aniq mem nomi ('Dexter meme', 'vine boom', 'bruh') yoki 'auto' / 'shok' / 'kulgi' / 'fail' / 'sad' / 'drama'"),
            voiceId: z.string().optional().describe("type='speech' uchun ixtiyoriy ovoz ID"),
            emotion: z.string().optional().describe("type='speech' uchun ixtiyoriy hissiyot"),
            maxDurationSec: z.number().min(0.5).max(60).optional().describe("type='meme' uchun ixtiyoriy maksimal uzunlik (sekund). Berilmasa mem TO'LIQ olinadi!"),
            pauseAfterMs: z.number().int().min(0).max(2000).optional().describe("Keyingi bo'lakgacha pauza (ms)"),
          })
        )
        .min(1)
        .max(40)
        .optional()
        .describe("Ketma-ket nutq va mem bo'laklari ro'yxati (tekis JSON format — ChatGPT MCP bilan 100% mos)."),
      voiceId: z.string().optional().default("gp-m1-news"),
      provider: z.enum(["auto", "gapiring", "hf_space", "elevenlabs"]).optional().default("auto"),
      emotion: z
        .string()
        .optional()
        .default("neutral")
        .describe("Hissiyot/drama rejimi: drama, suspense, heartbroken, heroic, monologue, romantic, storyteller, fearful, sceptical, warm, happy, calm, serious, angry, sad, neutral..."),
      speed: z.number().min(0.7).max(1.3).optional().default(1.0),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      autoPlace: z.boolean().optional().default(false).describe("true bo'lsa va text ichida [mem: ...] bo'lmasa, mos joylarga avtomatik mem qo'yadi."),
      maxMemes: z.number().int().min(1).max(6).optional().default(3),
      maxMemeSec: z.number().min(0.5).max(60).optional().describe("Ixtiyoriy: memni kesish chegarasi (sekund). Berilmasa mem TO'LIQ olinadi (60s gacha)."),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    },
    async (args) => {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, baseUrl, userId),
        store.listRules(userId),
      ]);
      const defaultEmotion = resolveEmotion(args.emotion) ?? "neutral";

      let segs: MixedSegmentInput[];
      if (args.segments && args.segments.length > 0) {
        segs = args.segments
          .map((s): MixedSegmentInput | null => {
            if (s.type === "speech") {
              const t = (s.text || "").trim();
              if (!t) return null;
              return {
                type: "speech",
                text: t,
                voiceId: s.voiceId,
                emotion: resolveEmotion(s.emotion) ?? defaultEmotion,
                pauseAfterMs: s.pauseAfterMs,
              };
            }
            const q = (s.query || s.text || "").trim();
            if (!q) return null;
            return {
              type: "meme",
              query: q,
              maxDurationSec: s.maxDurationSec,
              pauseAfterMs: s.pauseAfterMs,
            };
          })
          .filter((s): s is MixedSegmentInput => s !== null);
      } else if (args.text?.trim()) {
        let finalText = args.text.trim();
        if (args.autoPlace && !hasMemeTags(finalText)) {
          const injected = await injectAutoMemesIntoText(finalText, args.maxMemes, args.region);
          finalText = injected.text;
        }
        segs = parseInlineMemeSegments(finalText);
      } else {
        return {
          content: [{ type: "text", text: "text yoki segments kiriting." }],
          isError: true,
        };
      }

      const mixed = await synthesizeWithMemes({
        segments: segs,
        defaultVoiceId: args.voiceId,
        provider: args.provider,
        emotion: defaultEmotion,
        speed: args.speed,
        format: args.format,
        region: args.region,
        maxMemeSec: args.maxMemeSec,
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
        userId,
        rawText: args.text || segs.map((s) => (s.type === "speech" ? s.text : `[mem: ${s.query}]`)).join(" "),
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
        source: "mcp",
        fallbackUsed: mixed.fallbackUsed,
        createdAt: new Date().toISOString(),
      };
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId,
        source: "mcp",
        action: "synthesize_with_memes",
        detail: `${mixed.voiceName} • ${mixed.usedMemes.length} mem • ${Math.round(record.durationMs / 100) / 10}s`,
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
                providersUsed: mixed.providersUsed,
                modelUsed: mixed.modelUsed,
                usedMemes: mixed.usedMemes.map((m) => ({
                  query: m.query,
                  title: m.title,
                  source: m.source,
                  license: m.license,
                  moods: m.moods,
                  durationSec: Math.round(m.durationMs / 100) / 10,
                  autoSelected: m.autoSelected,
                })),
                normalizedText: record.normalizedText,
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
    "build_meme_timeline",
    "Video uchun ko'p mem va ixtiyoriy o'zbekcha nutqni aniq soniya (startSec) bo'yicha BITTA 00:00 dan boshlanadigan sinxron MP3/WAV/OGG trekka birlashtiradi! Masalan, 3.2s da vine boom, 15.0s da bruh, 24.4s da boshqa mem — foydalanuvchi 10 ta fayl yuklamasdan BITTA tayyor trek oladi va videoning 00:00 nuqtasiga tashlaydi (CapCut/Premiere/ffmpeg).",
    {
      events: z
        .array(
          z.object({
            startSec: z.number().min(0).max(300).describe("Videodagi boshlanish vaqti (sekund, masalan 24.4)"),
            type: z.enum(["meme", "speech"]).optional().default("meme"),
            query: z.string().optional().describe("type='meme' uchun mem nomi ('vine boom', 'bruh', 'Dexter meme') yoki 'auto' / 'shok' / 'kulgi'"),
            text: z.string().optional().describe("type='speech' uchun o'zbekcha matn"),
            voiceId: z.string().optional().describe("type='speech' uchun ovoz ID (gp-*, hf-*)"),
            emotion: z.string().optional().describe("type='speech' uchun hissiyot"),
            maxDurationSec: z.number().min(0.5).max(60).optional().describe("Ixtiyoriy kesish chegarasi; berilmasa mem TO'LIQ olinadi"),
            volumeDb: z.number().min(-12).max(3).optional().describe("Ovoz balandligi dB (-1.5 standart)"),
          })
        )
        .min(1)
        .max(25)
        .describe("Taym-kodli mem/nutq hodisalari ro'yxati."),
      totalDurationSec: z.number().min(1).max(300).optional().describe("Videoning umumiy uzunligi (sekund). Berilmasa oxirgi mem tugaguncha."),
      format: z.enum(["mp3", "wav", "ogg"]).optional().default("mp3"),
      region: z.enum(["ovozlab", "us", "ru", "all", "tr", "uk"]).optional().default("us"),
    },
    async (args) => {
      const [voices, rules] = await Promise.all([
        getAllVoices(store, baseUrl, userId),
        store.listRules(userId),
      ]);
      const built = await buildMemeTimeline({
        events: args.events.map((e) => ({
          ...e,
          emotion: resolveEmotion(e.emotion),
        })),
        totalDurationSec: args.totalDurationSec,
        format: args.format,
        region: args.region,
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
        userId,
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
        source: "mcp",
        fallbackUsed: false,
        createdAt: new Date().toISOString(),
      };
      await store.saveGeneration(record);
      await store.addAuditLog({
        id: randomUUID(),
        userId,
        source: "mcp",
        action: "build_meme_timeline",
        detail: `${built.placed.length} effekt • ${Math.round(record.durationMs / 100) / 10}s`,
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
                note: "Ushbu BITTA MP3 trekni video muharrirda 00:00 dan qo'ying — barcha memlar o'z taym-kodida tushadi.",
                placed: built.placed.map((p) => ({
                  startSec: p.startSec,
                  type: p.type,
                  title: p.title,
                  source: p.source,
                  license: p.license,
                  durationSec: Math.round(p.durationMs / 100) / 10,
                  autoSelected: p.autoSelected,
                })),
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
    "provider_health",
    "Ulangan TTS provayderlar (Gapiring v2 CPU, Navoiy TTS GPU, ElevenLabs) holatini ko'rsatadi.",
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
            text: `"${topic}" mavzusida 6–8 qatorli qiziqarli o'zbekcha podkast dialogi yozib ber va uni OvozLab synthesize_dialogue tool orqali provider='auto' bilan audio qilib yarat (Navoiy GPU ovozlari: hf-nilufar, hf-sevara, hf-davron, hf-umid; Gapiring v2 24/7 ovozlari: gp-f1-news, gp-f1-warm, gp-m1-news, gp-m1-book — ikkala katalogni aralashtirib ham ishlatish mumkin).`,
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
