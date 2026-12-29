import type { VoiceGender, VoiceInfo } from "./types.js";

export const BUILTIN_VOICES: VoiceInfo[] = [
  // === Navoiy TTS GPU (Colab T4 / Lightning / HF Space) ===
  {
    id: "hf-nilufar",
    provider: "hf_space",
    providerVoiceId: "female_nilufar",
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

export function findFallbackHfVoice(gender: VoiceGender): VoiceInfo {
  const id = gender === "female" ? "hf-nilufar" : "hf-davron";
  return BUILTIN_VOICES.find((v) => v.id === id) ?? BUILTIN_VOICES[0];
}

export function resolveVoiceById(voices: VoiceInfo[], requestedId?: string): VoiceInfo {
  const normalized = (requestedId || "").trim();
  const mappedId = LEGACY_VOICE_MAP[normalized.toLowerCase()] || normalized;
  return (
    voices.find((v) => v.id === mappedId || v.providerVoiceId === mappedId) ??
    voices.find((v) => v.id === "hf-nilufar") ??
    voices[0] ??
    BUILTIN_VOICES[0]
  );
}
