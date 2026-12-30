export type EmotionKey =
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
  | "angry"
  | "empathetic"
  | "curious"
  | "joking"
  | "grateful"
  | "worried"
  | "tired"
  | "irritated"
  | "confused"
  | "hurried"
  | "persuasive"
  | "elderly"
  | "drama"
  | "suspense"
  | "heartbroken"
  | "heroic"
  | "monologue"
  | "romantic"
  | "storyteller"
  | "fearful"
  | "sceptical";

export type EmotionGroup = "drama" | "core" | "human";

export interface EmotionMeta {
  key: EmotionKey;
  group: EmotionGroup;
  labelUz: string;
  labelEn: string;
  descriptionUz: string;
  /** Qaysi kataloglarda to'g'ridan-to'g'ri qo'llab-quvvatlanadi */
  catalogs: readonly ("gapiring_uz" | "navoiy_uz")[];
}

const GP_ONLY = ["gapiring_uz"] as const;
const BOTH = ["gapiring_uz", "navoiy_uz"] as const;

export const EMOTION_CATALOG: readonly EmotionMeta[] = [
  // === Drama & Kino ===
  { key: "drama", group: "drama", labelUz: "Drama / Kino (Hikoya)", labelEn: "Dramatic / Cinema", descriptionUz: "Gapiring Large v2 narrator/tale: ovoz kimligi o‘zgarmasdan chuqur, teatr va kino ohangi.", catalogs: BOTH },
  { key: "storyteller", group: "drama", labelUz: "Hikoyachi / Ertak", labelEn: "Storyteller / Tale", descriptionUz: "Audiokitob, ertak va dostonlar uchun ravon, ifodali ohang.", catalogs: GP_ONLY },
  { key: "heroic", group: "drama", labelUz: "Qahramonona / Epik", labelEn: "Heroic / Epic", descriptionUz: "Salmoqli, kuchli va ishontiruvchi treyler ohangi.", catalogs: GP_ONLY },
  { key: "monologue", group: "drama", labelUz: "Monolog / Ichki ovoz", labelEn: "Monologue", descriptionUz: "O‘ychan, sekinroq, barqaror narrator/book ovozi.", catalogs: GP_ONLY },
  { key: "suspense", group: "drama", labelUz: "Sirli / Tarang", labelEn: "Suspense / Tense", descriptionUz: "Triller va sirli hikoyalar uchun keskin, xavotirli ohang.", catalogs: GP_ONLY },
  { key: "heartbroken", group: "drama", labelUz: "Yurakdan ezilib (Tragik)", labelEn: "Heartbroken / Tragic", descriptionUz: "G‘amgin, chuqur dramatik kechinma (ohang pastroq va hissiyotli).", catalogs: GP_ONLY },
  { key: "romantic", group: "drama", labelUz: "Romantik / Mayin", labelEn: "Romantic / Soft", descriptionUz: "Yaqin, iliq va yumshoq samimiy ohang.", catalogs: GP_ONLY },
  { key: "fearful", group: "drama", labelUz: "Qo‘rquv / Vahima", labelEn: "Fearful / Anxious", descriptionUz: "Xavotir va keskin hayajonli ohang.", catalogs: GP_ONLY },
  { key: "sceptical", group: "drama", labelUz: "Shubhali / Kinoyali", labelEn: "Sceptical / Ironic", descriptionUz: "Shubha va yengil kinoya bilan aytilgan dialog ohangi.", catalogs: BOTH },

  // === Asosiy ===
  { key: "neutral", group: "core", labelUz: "Asl xarakter (Ovozning o‘zi)", labelEn: "Voice Default", descriptionUz: "Tanlangan ovozning o‘z tabiiy roli va uslubini saqlaydi.", catalogs: GP_ONLY },
  { key: "warm", group: "core", labelUz: "Iliq / Mehribon", labelEn: "Warm", descriptionUz: "Samimiy va iliq suhbat ohangi.", catalogs: BOTH },
  { key: "happy", group: "core", labelUz: "Xursand / Quvnoq", labelEn: "Cheerful", descriptionUz: "Yorug‘, quvnoq va ijobiy ohang.", catalogs: BOTH },
  { key: "calm", group: "core", labelUz: "Sokin / Vazmin", labelEn: "Calm", descriptionUz: "Xotirjam, tekis va ravon nutq.", catalogs: BOTH },
  { key: "serious", group: "core", labelUz: "Jiddiy / Diktor", labelEn: "Serious", descriptionUz: "Yangiliklar va rasmiy maqolalar uchun aniq diksiya.", catalogs: GP_ONLY },
  { key: "empathetic", group: "core", labelUz: "Hamdart / Samimiy", labelEn: "Empathetic", descriptionUz: "Tushunadigan, yumshoq qo‘llab-quvvatlovchi ohang.", catalogs: GP_ONLY },
  { key: "persuasive", group: "core", labelUz: "Ishontiruvchi", labelEn: "Persuasive", descriptionUz: "Taqdimot, reklama va kuchli nutq uchun.", catalogs: GP_ONLY },
  { key: "excited", group: "core", labelUz: "Jo‘shqin / Hayajonli", labelEn: "Excited", descriptionUz: "Tezroq va baland energiyali nutq.", catalogs: BOTH },
  { key: "whisper", group: "core", labelUz: "Mayin / Yumshoq (Pichir)", labelEn: "Soft / Whisper", descriptionUz: "Gapiring’da yumshoq ohang; Navoiy GPU’da pichirlab o‘qish.", catalogs: BOTH },

  // === Jonli inson hissiyotlari ===
  { key: "laughs", group: "human", labelUz: "Kulib / Hazil", labelEn: "Laughs", descriptionUz: "Kulgi aralash yengil va jonli nutq.", catalogs: GP_ONLY },
  { key: "joking", group: "human", labelUz: "Hazilkash", labelEn: "Joking", descriptionUz: "O‘ynoqi, hazil-mutoyiba ohangi.", catalogs: GP_ONLY },
  { key: "curious", group: "human", labelUz: "Qiziquvchan", labelEn: "Curious", descriptionUz: "Savol beruvchi, jonli qiziqish ohangi.", catalogs: GP_ONLY },
  { key: "grateful", group: "human", labelUz: "Minnatdor", labelEn: "Grateful", descriptionUz: "Chuqur rahmat va minnatdorlik ohangi.", catalogs: GP_ONLY },
  { key: "surprised", group: "human", labelUz: "Hayratda", labelEn: "Surprised", descriptionUz: "Kutilmagan ajablanish ohangi.", catalogs: BOTH },
  { key: "worried", group: "human", labelUz: "Xavotirli", labelEn: "Worried", descriptionUz: "Tashvish va bezovtalik aralash nutq.", catalogs: BOTH },
  { key: "sad", group: "human", labelUz: "Xafa / G‘amgin", labelEn: "Sad", descriptionUz: "Tushkun va mungli ohang.", catalogs: BOTH },
  { key: "tired", group: "human", labelUz: "Charchagan", labelEn: "Tired", descriptionUz: "Sekin, og‘ir toliqqan ovoz.", catalogs: BOTH },
  { key: "confused", group: "human", labelUz: "Hayron / Ikkilanib", labelEn: "Confused", descriptionUz: "Ikkilanish va tushunmaslik ohangi.", catalogs: GP_ONLY },
  { key: "hurried", group: "human", labelUz: "Shoshilib", labelEn: "Hurried", descriptionUz: "Shoshilinch, tez aytilgan gap.", catalogs: GP_ONLY },
  { key: "irritated", group: "human", labelUz: "Asabiy / Norozi", labelEn: "Irritated", descriptionUz: "Keskin, norozi ohang.", catalogs: GP_ONLY },
  { key: "angry", group: "human", labelUz: "Jahldor", labelEn: "Angry", descriptionUz: "Kuchli g‘azab va keskinlik ohangi.", catalogs: BOTH },
  { key: "elderly", group: "human", labelUz: "Keksa (ovoz o‘zgaradi)", labelEn: "Elderly", descriptionUz: "Keksa inson tembri bilan o‘qiydi (ovoz yoshini o‘zgartiradi).", catalogs: GP_ONLY },
] as const;

export const DRAMA_EMOTIONS = new Set<EmotionKey>([
  "drama",
  "suspense",
  "heartbroken",
  "heroic",
  "monologue",
  "romantic",
  "storyteller",
  "fearful",
  "sceptical",
]);

export const ALL_EMOTIONS: readonly EmotionKey[] = EMOTION_CATALOG.map((e) => e.key);

export interface ParsedSegment {
  text: string;
  emotion: EmotionKey;
  pauseAfterMs: number;
  elevenLabsTag?: string;
}

const TAG_TO_EMOTION: Record<string, { emotion: EmotionKey; elevenLabsTag?: string }> = {
  drama: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  dramatik: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  dramalik: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  dramatic: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  kino: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  cinema: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  teatr: { emotion: "drama", elevenLabsTag: "[dramatically]" },
  suspense: { emotion: "suspense", elevenLabsTag: "[tense]" },
  sirli: { emotion: "suspense", elevenLabsTag: "[tense]" },
  tarang: { emotion: "suspense", elevenLabsTag: "[tense]" },
  tense: { emotion: "suspense", elevenLabsTag: "[tense]" },
  triller: { emotion: "suspense", elevenLabsTag: "[tense]" },
  heartbroken: { emotion: "heartbroken", elevenLabsTag: "[heartbroken]" },
  tragik: { emotion: "heartbroken", elevenLabsTag: "[sad]" },
  tragediya: { emotion: "heartbroken", elevenLabsTag: "[sad]" },
  "yurakdan": { emotion: "heartbroken", elevenLabsTag: "[sad]" },
  heroic: { emotion: "heroic", elevenLabsTag: "[epic]" },
  qahramon: { emotion: "heroic", elevenLabsTag: "[epic]" },
  qahramonona: { emotion: "heroic", elevenLabsTag: "[epic]" },
  epik: { emotion: "heroic", elevenLabsTag: "[epic]" },
  epic: { emotion: "heroic", elevenLabsTag: "[epic]" },
  treyler: { emotion: "heroic", elevenLabsTag: "[epic]" },
  monologue: { emotion: "monologue", elevenLabsTag: "[reflective]" },
  monolog: { emotion: "monologue", elevenLabsTag: "[reflective]" },
  romantic: { emotion: "romantic", elevenLabsTag: "[softly]" },
  romantik: { emotion: "romantic", elevenLabsTag: "[softly]" },
  storyteller: { emotion: "storyteller", elevenLabsTag: "[storytelling]" },
  hikoya: { emotion: "storyteller", elevenLabsTag: "[storytelling]" },
  hikoyachi: { emotion: "storyteller", elevenLabsTag: "[storytelling]" },
  ertak: { emotion: "storyteller", elevenLabsTag: "[storytelling]" },
  tale: { emotion: "storyteller", elevenLabsTag: "[storytelling]" },
  fearful: { emotion: "fearful", elevenLabsTag: "[scared]" },
  "qo'rquv": { emotion: "fearful", elevenLabsTag: "[scared]" },
  "qo‘rquv": { emotion: "fearful", elevenLabsTag: "[scared]" },
  "qo'rqinchli": { emotion: "fearful", elevenLabsTag: "[scared]" },
  "qo‘rqinchli": { emotion: "fearful", elevenLabsTag: "[scared]" },
  vahima: { emotion: "fearful", elevenLabsTag: "[scared]" },
  scared: { emotion: "fearful", elevenLabsTag: "[scared]" },
  sceptical: { emotion: "sceptical", elevenLabsTag: "[skeptical]" },
  skeptical: { emotion: "sceptical", elevenLabsTag: "[skeptical]" },
  shubhali: { emotion: "sceptical", elevenLabsTag: "[skeptical]" },
  kinoya: { emotion: "sceptical", elevenLabsTag: "[ironic]" },
  xursand: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  quvnoq: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  happy: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  cheerful: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  kulib: { emotion: "laughs", elevenLabsTag: "[laughs]" },
  laughs: { emotion: "laughs", elevenLabsTag: "[laughs]" },
  laugh: { emotion: "laughs", elevenLabsTag: "[laughs]" },
  pichirlab: { emotion: "whisper", elevenLabsTag: "[whispering]" },
  whisper: { emotion: "whisper", elevenLabsTag: "[whispering]" },
  whispering: { emotion: "whisper", elevenLabsTag: "[whispering]" },
  jiddiy: { emotion: "serious", elevenLabsTag: "[serious]" },
  serious: { emotion: "serious", elevenLabsTag: "[serious]" },
  sokin: { emotion: "calm", elevenLabsTag: "[calm]" },
  calm: { emotion: "calm", elevenLabsTag: "[calm]" },
  iliq: { emotion: "warm", elevenLabsTag: "[warmly]" },
  warm: { emotion: "warm", elevenLabsTag: "[warmly]" },
  xafa: { emotion: "sad", elevenLabsTag: "[sad]" },
  sad: { emotion: "sad", elevenLabsTag: "[sad]" },
  hayratda: { emotion: "surprised", elevenLabsTag: "[surprised]" },
  surprised: { emotion: "surprised", elevenLabsTag: "[surprised]" },
  hayajonli: { emotion: "excited", elevenLabsTag: "[excited]" },
  excited: { emotion: "excited", elevenLabsTag: "[excited]" },
  jahldor: { emotion: "angry", elevenLabsTag: "[angry]" },
  angry: { emotion: "angry", elevenLabsTag: "[angry]" },
  hamdart: { emotion: "empathetic", elevenLabsTag: "[empathetic]" },
  empathetic: { emotion: "empathetic", elevenLabsTag: "[empathetic]" },
  qiziquvchan: { emotion: "curious", elevenLabsTag: "[curious]" },
  curious: { emotion: "curious", elevenLabsTag: "[curious]" },
  hazil: { emotion: "joking", elevenLabsTag: "[playful]" },
  joking: { emotion: "joking", elevenLabsTag: "[playful]" },
  minnatdor: { emotion: "grateful", elevenLabsTag: "[warmly]" },
  grateful: { emotion: "grateful", elevenLabsTag: "[warmly]" },
  xavotirli: { emotion: "worried", elevenLabsTag: "[worried]" },
  worried: { emotion: "worried", elevenLabsTag: "[worried]" },
  charchagan: { emotion: "tired", elevenLabsTag: "[tired]" },
  tired: { emotion: "tired", elevenLabsTag: "[tired]" },
  asabiy: { emotion: "irritated", elevenLabsTag: "[annoyed]" },
  irritated: { emotion: "irritated", elevenLabsTag: "[annoyed]" },
  hayron: { emotion: "confused", elevenLabsTag: "[confused]" },
  confused: { emotion: "confused", elevenLabsTag: "[confused]" },
  shoshilib: { emotion: "hurried", elevenLabsTag: "[rushed]" },
  hurried: { emotion: "hurried", elevenLabsTag: "[rushed]" },
  ishontirib: { emotion: "persuasive", elevenLabsTag: "[confident]" },
  persuasive: { emotion: "persuasive", elevenLabsTag: "[confident]" },
  keksa: { emotion: "elderly" },
  elderly: { emotion: "elderly" },
  oddiy: { emotion: "neutral" },
  neutral: { emotion: "neutral" },
};

const INLINE_EVENT_TOKENS = new Set(["nafas", "breath", "xo'rsinib", "xo‘rsinib", "xo’rsinib", "sigh"]);

/**
 * Erkin o'zbek/ingliz hissiyot nomini aniq EmotionKey ga o'giradi
 * (masalan: "dramalik" -> "drama", "qo'rqinchli" -> "fearful", "kino" -> "drama").
 */
export function resolveEmotion(raw?: string): EmotionKey | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if ((ALL_EMOTIONS as readonly string[]).includes(cleaned)) {
    return cleaned as EmotionKey;
  }
  const exact = TAG_TO_EMOTION[cleaned];
  if (exact) return exact.emotion;
  const normalized = cleaned.replace(/[’ʻʼ]/g, "'");
  if (TAG_TO_EMOTION[normalized]) return TAG_TO_EMOTION[normalized].emotion;
  if (/dram|kino|teatr/.test(normalized)) return "drama";
  if (/suspen|sirli|triller|tarang/.test(normalized)) return "suspense";
  if (/trag|yurak|ezil|heartbr/.test(normalized)) return "heartbroken";
  if (/qahram|epik|epic|hero|treyler/.test(normalized)) return "heroic";
  if (/monolog/.test(normalized)) return "monologue";
  if (/romant/.test(normalized)) return "romantic";
  if (/ertak|hikoya|story|tale/.test(normalized)) return "storyteller";
  if (/qo'?rq|vahima|fear|scared/.test(normalized)) return "fearful";
  if (/shubh|kinoya|skept|scept/.test(normalized)) return "sceptical";
  return undefined;
}

export const AVAILABLE_AUDIO_TAGS = [
  { tag: "[drama]", labelUz: "Drama", labelEn: "Drama", emotion: "drama" as EmotionKey },
  { tag: "[nafas]", labelUz: "Nafas", labelEn: "Breath", emotion: "neutral" as EmotionKey },
  { tag: "[xo‘rsinib]", labelUz: "Xo‘rsinib", labelEn: "Sigh", emotion: "heartbroken" as EmotionKey },
  { tag: "[kulib]", labelUz: "Kulib", labelEn: "Laughs", emotion: "laughs" as EmotionKey },
  { tag: "[iliq]", labelUz: "Iliq", labelEn: "Warm", emotion: "warm" as EmotionKey },
  { tag: "[xursand]", labelUz: "Xursand", labelEn: "Cheerful", emotion: "happy" as EmotionKey },
  { tag: "[sokin]", labelUz: "Sokin", labelEn: "Calm", emotion: "calm" as EmotionKey },
  { tag: "[jiddiy]", labelUz: "Jiddiy", labelEn: "Serious", emotion: "serious" as EmotionKey },
  { tag: "[pichirlab]", labelUz: "Pichirlab", labelEn: "Whisper", emotion: "whisper" as EmotionKey },
  { tag: "[hayratda]", labelUz: "Hayratda", labelEn: "Surprised", emotion: "surprised" as EmotionKey },
  { tag: "[pauza: 0.8s]", labelUz: "Pauza 0.8s", labelEn: "Pause 0.8s", emotion: "neutral" as EmotionKey },
  { tag: "[pauza: 1.5s]", labelUz: "Pauza 1.5s", labelEn: "Pause 1.5s", emotion: "neutral" as EmotionKey },
];

export function parseAudioTags(
  input: string,
  defaultEmotion: EmotionKey = "neutral"
): ParsedSegment[] {
  const regex = /\[([^\[\]]{1,32})\]/g;
  const segments: ParsedSegment[] = [];
  let currentEmotion: EmotionKey = defaultEmotion;
  let currentTag: string | undefined;
  let lastIndex = 0;

  const pushText = (raw: string, pauseAfterMs = 0) => {
    const cleaned = raw.replace(/\s+/g, " ").trim();
    if (!cleaned) {
      if (pauseAfterMs > 0 && segments.length > 0) {
        segments[segments.length - 1].pauseAfterMs = Math.min(
          5000,
          segments[segments.length - 1].pauseAfterMs + pauseAfterMs
        );
      }
      return;
    }
    segments.push({
      text: cleaned,
      emotion: currentEmotion,
      pauseAfterMs,
      elevenLabsTag: currentTag,
    });
  };

  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const before = input.slice(lastIndex, match.index);
    const token = match[1].trim().toLowerCase();
    lastIndex = match.index + match[0].length;

    const pauseMatch = token.match(/^(?:pauza|pause)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(ms|s|sek)?$/);
    if (pauseMatch) {
      const value = Number(pauseMatch[1].replace(",", "."));
      const unit = pauseMatch[2] || "s";
      const ms = unit === "ms" ? Math.round(value) : Math.round(value * 1000);
      pushText(before, Math.max(100, Math.min(5000, ms)));
      continue;
    }

    if (INLINE_EVENT_TOKENS.has(token)) {
      pushText(before, 220);
      continue;
    }

    const mapped = TAG_TO_EMOTION[token];
    if (mapped) {
      pushText(before, 0);
      currentEmotion = mapped.emotion;
      currentTag = mapped.elevenLabsTag;
    } else {
      pushText(before + match[0], 0);
    }
  }

  pushText(input.slice(lastIndex), 0);
  return segments;
}

export function stripAudioTags(input: string): string {
  return parseAudioTags(input)
    .map((s) => s.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
