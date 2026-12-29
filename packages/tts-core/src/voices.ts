import type { VoiceGender, VoiceInfo } from "./types.js";

export const GAPIRING_VOICES: VoiceInfo[] = [
  // === Gapiring v2 (O'zbekcha 24/7 CPU — Colab kerak emas!) ===
  {
    id: "gp-m1-news",
    provider: "gapiring",
    providerVoiceId: "m1",
    catalog: "gapiring_uz",
    name: "Akmal (Diktor)",
    gender: "male",
    ageLabelUz: "Erkak diktor",
    styleLabelUz: "Jiddiy · Yangiliklar",
    descriptionUz: "Gapiring v2 (24/7 CPU): jiddiy, aniq va salmoqli erkak yangiliklar diktori. Inglizcha so‘zlarni tabiiy o‘qiydi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "news",
    gapiringSerious: true,
  },
  {
    id: "gp-m1-book",
    provider: "gapiring",
    providerVoiceId: "m1",
    catalog: "gapiring_uz",
    name: "Temur (Audiokitob)",
    gender: "male",
    ageLabelUz: "Hikoyachi erkak",
    styleLabelUz: "Chuqur · Kitob",
    descriptionUz: "Gapiring v2 (24/7 CPU): uzun matn va audiokitoblar uchun vazmin, tiniq erkak ovozi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "book",
  },
  {
    id: "gp-m1-article",
    provider: "gapiring",
    providerVoiceId: "m1",
    catalog: "gapiring_uz",
    name: "Javohir (Maqola)",
    gender: "male",
    ageLabelUz: "Erkak diktor",
    styleLabelUz: "Jiddiy · Maqola",
    descriptionUz: "Gapiring v2 (24/7 CPU): analitika, ta’lim va texnik maqolalarni jiddiy va ravon o‘qiydi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "article",
    gapiringSerious: true,
  },
  {
    id: "gp-m1-formal",
    provider: "gapiring",
    providerVoiceId: "m1",
    catalog: "gapiring_uz",
    name: "Bekzod (Rasmiy)",
    gender: "male",
    ageLabelUz: "Erkak",
    styleLabelUz: "Jiddiy · Rasmiy",
    descriptionUz: "Gapiring v2 (24/7 CPU): e’lon, qo‘llanma va rasmiy xabarlar uchun tekis diksiya.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "assistant_formal",
    gapiringManner: "serious",
  },
  {
    id: "gp-m1-calm",
    provider: "gapiring",
    providerVoiceId: "m1",
    catalog: "gapiring_uz",
    name: "Otabek (Sokin)",
    gender: "male",
    ageLabelUz: "Erkak",
    styleLabelUz: "Sokin · Sekin",
    descriptionUz: "Gapiring v2 (24/7 CPU): sekin va xotirjam tushuntirish ohangidagi erkak ovozi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "operator",
    gapiringManner: "calm",
    gapiringPace: "slow",
  },
  {
    id: "gp-f1-news",
    provider: "gapiring",
    providerVoiceId: "f1",
    catalog: "gapiring_uz",
    name: "Laylo (Diktor)",
    gender: "female",
    ageLabelUz: "Ayol diktor",
    styleLabelUz: "Jiddiy · Yangiliklar",
    descriptionUz: "Gapiring v2 (24/7 CPU): jiddiy, aniq va rasmiy ayol yangiliklar diktori.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "news",
    gapiringSerious: true,
  },
  {
    id: "gp-f1-book",
    provider: "gapiring",
    providerVoiceId: "f1",
    catalog: "gapiring_uz",
    name: "Kamola (Audiokitob)",
    gender: "female",
    ageLabelUz: "Ayol",
    styleLabelUz: "Vazmin · Kitob",
    descriptionUz: "Gapiring v2 (24/7 CPU): uzun matn va audiokitoblar uchun tiniq ayol ovozi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "book",
  },
  {
    id: "gp-f1-warm",
    provider: "gapiring",
    providerVoiceId: "f1",
    catalog: "gapiring_uz",
    name: "Shahnoza (Iliq)",
    gender: "female",
    ageLabelUz: "Qiz / Ayol",
    styleLabelUz: "Iliq · Suhbat",
    descriptionUz: "Gapiring v2 (24/7 CPU): samimiy va jonli virtual yordamchi ayol ovozi.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "assistant",
    gapiringManner: "warm",
  },
  {
    id: "gp-f1-tale",
    provider: "gapiring",
    providerVoiceId: "f1",
    catalog: "gapiring_uz",
    name: "Ziyoda (Ertak)",
    gender: "female",
    ageLabelUz: "Ayol",
    styleLabelUz: "Mayin · Ertak",
    descriptionUz: "Gapiring v2 (24/7 CPU): hikoya va ertaklar uchun ifodali ohang.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "narrator",
    gapiringManner: "tale",
  },
  {
    id: "gp-f1-formal",
    provider: "gapiring",
    providerVoiceId: "f1",
    catalog: "gapiring_uz",
    name: "Dilnoza (Rasmiy)",
    gender: "female",
    ageLabelUz: "Ayol",
    styleLabelUz: "Jiddiy · Rasmiy",
    descriptionUz: "Gapiring v2 (24/7 CPU): rasmiy e’lon va ma’lumotnoma uchun tekis ovoz.",
    languages: ["uz"],
    supportsEmotions: true,
    isCloned: false,
    gapiringRole: "assistant_formal",
    gapiringManner: "serious",
  },
];

export const NAVOIY_VOICES: VoiceInfo[] = [
  // === Navoiy TTS GPU (O'zbekcha asosiy katalog) ===
  {
    id: "hf-nilufar",
    provider: "hf_space",
    providerVoiceId: "female_nilufar",
    catalog: "navoiy_uz",
    name: "Nilufar (AI)",
    gender: "female",
    ageLabelUz: "Qiz bola / Ayol",
    styleLabelUz: "Hissiyotli (Navoiy GPU)",
    descriptionUz: "Navoiy TTS GPU serveridagi hissiyotli qiz bola ovozi. Murakkab gap, rus/ingliz atamalar va iliq intonatsiya bilan.",
    languages: ["uz", "ru", "en"],
    supportsEmotions: true,
    isCloned: false,
  },
  {
    id: "hf-sevara",
    provider: "hf_space",
    providerVoiceId: "female_sevara",
    catalog: "navoiy_uz",
    name: "Sevara (AI)",
    gender: "female",
    ageLabelUz: "Yosh qiz bola",
    styleLabelUz: "Quvnoq (Navoiy GPU)",
    descriptionUz: "Yengil va quvnoq yosh qiz bola ovozi. Dialog, hikoya va ijtimoiy tarmoq videolari uchun.",
    languages: ["uz", "ru", "en"],
    supportsEmotions: true,
    isCloned: false,
  },
  {
    id: "hf-davron",
    provider: "hf_space",
    providerVoiceId: "male_davron",
    catalog: "navoiy_uz",
    name: "Davron (AI)",
    gender: "male",
    ageLabelUz: "Yigit / Erkak",
    styleLabelUz: "Hissiyotli (Navoiy GPU)",
    descriptionUz: "Navoiy TTS GPU serveridagi tabiiy erkak ovozi. Audiokitob, podkast va murakkab matnlar uchun.",
    languages: ["uz", "ru", "en"],
    supportsEmotions: true,
    isCloned: false,
  },
  {
    id: "hf-umid",
    provider: "hf_space",
    providerVoiceId: "male_umid",
    catalog: "navoiy_uz",
    name: "Umid (AI)",
    gender: "male",
    ageLabelUz: "Hikoyachi erkak",
    styleLabelUz: "Sokin (Navoiy GPU)",
    descriptionUz: "Chuqur va bosiq audiokitob hikoyachi ovozi.",
    languages: ["uz", "ru", "en"],
    supportsEmotions: true,
    isCloned: false,
  },
];

export const BUILTIN_VOICES: VoiceInfo[] = [
  ...GAPIRING_VOICES,
  ...NAVOIY_VOICES,
];

// Eski keshlangan ChatGPT/API so'rovlarini avtomatik Navoiy TTS GPU ovozlariga o'giradi
export const LEGACY_VOICE_MAP: Record<string, string> = {
  "uz-madina": "hf-nilufar",
  "uz-malika": "hf-sevara",
  "uz-nigora": "hf-nilufar",
  "uz-sardor": "hf-davron",
  "uz-bobur": "hf-umid",
  "madina": "hf-nilufar",
  "malika": "hf-sevara",
  "nigora": "hf-nilufar",
  "sardor": "hf-davron",
  "bobur": "hf-umid",
};

// Katalog / dvigatel nomlari orqali chaqirilganda aniq ovozga yo'naltiradi
export const CATALOG_ALIAS_MAP: Record<string, string> = {
  "gapiring": "gp-m1-news",
  "gapiring-uz": "gp-m1-news",
  "gapiring-v2": "gp-m1-news",
  "gapiring-cpu": "gp-m1-news",
  "gapiring-male": "gp-m1-news",
  "gapiring-erkak": "gp-m1-news",
  "gapiring-bola": "gp-m1-news",
  "gapiring-yigit": "gp-m1-news",
  "gapiring-diktor": "gp-m1-news",
  "gapiring-female": "gp-f1-news",
  "gapiring-ayol": "gp-f1-news",
  "gapiring-qiz": "gp-f1-news",
  "navoiy": "hf-nilufar",
  "navoiy-uz": "hf-nilufar",
  "navoiy-tts": "hf-nilufar",
  "navoiy-gpu": "hf-nilufar",
  "navoiy-female": "hf-nilufar",
  "navoiy-ayol": "hf-nilufar",
  "navoiy-qiz": "hf-nilufar",
  "navoiy-male": "hf-davron",
  "navoiy-erkak": "hf-davron",
  "navoiy-bola": "hf-davron",
  "navoiy-yigit": "hf-davron",
};

function baseVoiceName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function toSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function matchInPool(pool: VoiceInfo[], query: string): VoiceInfo | undefined {
  const lower = query.trim().toLowerCase();
  if (!lower) return undefined;
  const slug = toSlug(lower);
  const baseQuery = baseVoiceName(lower);

  return (
    pool.find((v) => v.id.toLowerCase() === lower) ??
    pool.find((v) => v.providerVoiceId.toLowerCase() === lower) ??
    pool.find((v) => v.name.toLowerCase() === lower) ??
    pool.find((v) => baseVoiceName(v.name) === baseQuery) ??
    pool.find((v) => toSlug(baseVoiceName(v.name)) === slug)
  );
}

export function findFallbackHfVoice(gender: VoiceGender): VoiceInfo {
  const id = gender === "female" ? "hf-nilufar" : "hf-davron";
  return NAVOIY_VOICES.find((v) => v.id === id) ?? NAVOIY_VOICES[0];
}

export function resolveVoiceById(voices: VoiceInfo[], requestedId?: string): VoiceInfo {
  const normalized = (requestedId || "").trim();
  const lower = normalized.toLowerCase();
  const slug = toSlug(lower);

  const mappedId = LEGACY_VOICE_MAP[lower] || CATALOG_ALIAS_MAP[slug];
  if (mappedId) {
    const mapped = voices.find((v) => v.id === mappedId);
    if (mapped) return mapped;
  }

  const direct = matchInPool(voices, lower);
  if (direct) return direct;

  // "navoiy umid", "gapiring laylo", "gapiring-shahnoza" kabi prefiksli nomlar
  if (slug.startsWith("gapiring-")) {
    const rest = slug.slice("gapiring-".length);
    const gpPool = voices.filter((v) => v.provider === "gapiring");
    const matched = matchInPool(gpPool, rest);
    if (matched) return matched;
  }
  if (slug.startsWith("navoiy-")) {
    const rest = slug.slice("navoiy-".length).replace(/^(tts|gpu|uz)-/, "");
    const hfPool = voices.filter((v) => v.provider === "hf_space");
    const matched = matchInPool(hfPool, rest);
    if (matched) return matched;
  }

  return (
    voices.find((v) => v.id === "gp-m1-news") ??
    voices[0] ??
    GAPIRING_VOICES[0]
  );
}
