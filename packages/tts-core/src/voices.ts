import type { VoiceGender, VoiceInfo } from "./types.js";

export const BUILTIN_VOICES: VoiceInfo[] = [
  // === Navoiy TTS GPU (Colab T4 / Lightning / HF Space — asosiy, eng tabiiy ovozlar) ===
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

  // === Edge-TTS (bepul zaxira, faqat ENABLE_EDGE_TTS=true bo'lganda) ===
  {
    id: "uz-madina",
    provider: "edge_tts",
    providerVoiceId: "uz-UZ-MadinaNeural",
    name: "Madina",
    gender: "female",
    ageLabelUz: "Yosh ayol / Qiz bola",
    styleLabelUz: "Tiniq standart",
    descriptionUz: "O\u2018zbek tilida eng tiniq va tabiiy qiz bola/ayol ovozi. Maqola, yangilik va kundalik matnlar uchun.",
    languages: ["uz"],
    supportsEmotions: false,
    isCloned: false,
    edgeRateOffset: 0,
    edgePitchHz: 0,
  },
  {
    id: "uz-malika",
    provider: "edge_tts",
    providerVoiceId: "uz-UZ-MadinaNeural",
    name: "Malika",
    gender: "female",
    ageLabelUz: "Qiz bola (yorqin)",
    styleLabelUz: "Jonli & yengil",
    descriptionUz: "Yorqinroq va quvnoqroq qiz bola ovozi. Reels, TikTok, darslik va qisqa videolar uchun juda mos.",
    languages: ["uz"],
    supportsEmotions: false,
    isCloned: false,
    edgeRateOffset: 3,
    edgePitchHz: 0, // Pitch-shift robotik metallik tovush beradi — 0Hz eng tabiiy!
  },
  {
    id: "uz-nigora",
    provider: "edge_tts",
    providerVoiceId: "uz-UZ-MadinaNeural",
    name: "Nigora",
    gender: "female",
    ageLabelUz: "Diktor ayol",
    styleLabelUz: "Sokin & vazmin",
    descriptionUz: "Sokin va mayin ovoz. Audiokitob, hikoya va tungi podkastlar uchun.",
    languages: ["uz"],
    supportsEmotions: false,
    isCloned: false,
    edgeRateOffset: -4,
    edgePitchHz: 0, // Pitch-shift robotik metallik tovush beradi — 0Hz eng tabiiy!
  },
  {
    id: "uz-sardor",
    provider: "edge_tts",
    providerVoiceId: "uz-UZ-SardorNeural",
    name: "Sardor",
    gender: "male",
    ageLabelUz: "Yigit / Erkak",
    styleLabelUz: "Tiniq standart",
    descriptionUz: "O\u2018zbek tilida ravon va tiniq erkak ovozi. Ta\u2019lim, sharh va umumiy matnlar uchun.",
    languages: ["uz"],
    supportsEmotions: false,
    isCloned: false,
    edgeRateOffset: 0,
    edgePitchHz: 0,
  },
  {
    id: "uz-bobur",
    provider: "edge_tts",
    providerVoiceId: "uz-UZ-SardorNeural",
    name: "Bobur",
    gender: "male",
    ageLabelUz: "Diktor erkak",
    styleLabelUz: "Jiddiy & chuqur",
    descriptionUz: "Bosiq va salmoqli erkak diktor ovozi. Yangiliklar, hujjatli matnlar va audiokitoblar uchun.",
    languages: ["uz"],
    supportsEmotions: false,
    isCloned: false,
    edgeRateOffset: -3,
    edgePitchHz: 0, // Pitch-shift robotik metallik tovush beradi — 0Hz eng tabiiy!
  },
];

export function findFallbackEdgeVoice(gender: VoiceGender): VoiceInfo {
  const id = gender === "female" ? "uz-madina" : "uz-sardor";
  return BUILTIN_VOICES.find((v) => v.id === id) ?? BUILTIN_VOICES[0];
}

export function findFallbackHfVoice(gender: VoiceGender): VoiceInfo {
  const id = gender === "female" ? "hf-nilufar" : "hf-davron";
  return BUILTIN_VOICES.find((v) => v.id === id) ?? BUILTIN_VOICES[0];
}
