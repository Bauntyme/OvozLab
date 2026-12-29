import type { VoiceGender, VoiceInfo } from "./types.js";

export const KITTENTTS_ALLOWED_LANGS = ["en", "ru", "tr", "ar", "fr", "it", "nl"] as const;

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

function ktVoice(
  id: string,
  providerVoiceId: string,
  name: string,
  gender: VoiceGender,
  lang: (typeof KITTENTTS_ALLOWED_LANGS)[number],
  styleLabelUz: string,
  descriptionUz: string
): VoiceInfo {
  return {
    id,
    provider: "kittentts",
    providerVoiceId,
    catalog: "kittentts",
    name,
    gender,
    ageLabelUz: gender === "female" ? "Ayol / Qiz" : "Erkak",
    styleLabelUz,
    descriptionUz,
    languages: [lang],
    supportsEmotions: true,
    isCloned: false,
  };
}

/**
 * KittenTTS 2 alohida katalog (KittenML/kitten-tts-2).
 * Ruxsat etilgan tillar: EN, RU, TR, AR, FR, IT, NL.
 * Chiqarib tashlangan: hi/in, id, pt, pl, ko, ja, zh, de, es.
 */
export const KITTENTTS_VOICES: VoiceInfo[] = [
  // === English (en) ===
  ktVoice("kt-bella", "Bella", "Bella", "female", "en", "Tabiiy (EN)", "Ingliz tilida tiniq va tabiiy ayol ovozi."),
  ktVoice("kt-luna", "Luna", "Luna", "female", "en", "Mayin (EN)", "Yengil va yoqimli inglizcha ayol ovozi."),
  ktVoice("kt-maeve", "Maeve", "Maeve", "female", "en", "Hikoyachi (EN)", "Iliq va sokin inglizcha audiokitob ovozi."),
  ktVoice("kt-kiki", "Kiki", "Kiki", "female", "en", "Jonli (EN)", "Quvnoq va hissiyotli yosh inglizcha ovoz."),
  ktVoice("kt-rosie", "Rosie", "Rosie", "female", "en", "Do‘stona (EN)", "Yengil suhbat uslubidagi ayol ovozi."),
  ktVoice("kt-news-en", "NewsAnchorFemale", "News Anchor", "female", "en", "Diktor (EN)", "Yangiliklar va rasmiy chiqishlar uchun."),
  ktVoice("kt-audiobook-en", "AudiobookNarratorFemale", "Narrator", "female", "en", "Audiokitob (EN)", "Badiiy va hujjatli matnlar uchun."),
  ktVoice("kt-weather-en", "WeatherPresenterCheerful", "Weather Cheerful", "female", "en", "Quvnoq (EN)", "Efir va prezentatsiya uchun yorqin ovoz."),
  ktVoice("kt-bruno", "Bruno", "Bruno", "male", "en", "Standart (EN)", "KittenTTS 2 asosiy tabiiy erkak ovozi."),
  ktVoice("kt-jasper", "Jasper", "Jasper", "male", "en", "Ravon (EN)", "Maqola va podkast uchun tiniq erkak ovozi."),
  ktVoice("kt-marcus", "Marcus", "Marcus", "male", "en", "Radio DJ (EN)", "Silliq va chuqur radio boshlovchi ovozi."),
  ktVoice("kt-hugo", "Hugo", "Hugo", "male", "en", "Bosiq (EN)", "Jiddiy va vazmin erkak ovozi."),
  ktVoice("kt-leo", "Leo", "Leo", "male", "en", "Yosh (EN)", "Zamonaviy yosh erkak ovozi."),
  ktVoice("kt-alfred", "Alfred", "Alfred", "male", "en", "Iliq (EN)", "Chuqur va mehribon katta yoshli ovoz."),

  // === Russian (ru) ===
  ktVoice("kt-ru", "Russian", "Russian", "female", "ru", "Standart (RU)", "Rus tilidagi asosiy tabiiy ovoz."),
  ktVoice("kt-ru-babushka", "RussianBabushka", "Babushka", "female", "ru", "Hikoyachi (RU)", "Iliq va xalqona ruscha hikoyachi ovozi."),
  ktVoice("kt-ru-teacher", "RussianLiteratureTeacher", "Lit. Teacher", "female", "ru", "O‘qituvchi (RU)", "Dona-dona va ravon ruscha diksiya."),
  ktVoice("kt-ru-fairytale", "RussianFairyTale", "Fairy Tale", "female", "ru", "Ertak (RU)", "Ertak va hikoyalar uchun mayin ovoz."),
  ktVoice("kt-ru-space", "RussianSpaceControl", "Space Control", "male", "ru", "Jiddiy (RU)", "Rasmiy va vazmin erkak diktor ovozi."),
  ktVoice("kt-ru-taxi", "RussianTaxiDriver", "Driver", "male", "ru", "Suhbat (RU)", "Jonli va erkin ruscha erkak ovozi."),
  ktVoice("kt-ru-hockey", "RussianHockeyCheer", "Commentator", "male", "ru", "Energiya (RU)", "Jo‘shqin va tez ruscha sharhlovchi."),

  // === Turkish (tr) ===
  ktVoice("kt-tr-news", "TurkishNewsAnchor", "News Anchor (TR)", "female", "tr", "Diktor (TR)", "Turk tilida tiniq yangiliklar diktori."),
  ktVoice("kt-tr-grandma", "TurkishGrandmaCooking", "Anneanne (TR)", "female", "tr", "Iliq (TR)", "Mehribon va tabiiy turkcha hikoyachi."),
  ktVoice("kt-tr-fisherman", "TurkishFisherman", "Fisherman (TR)", "male", "tr", "Hikoyachi (TR)", "Chuqur va samimiy turkcha erkak ovozi."),

  // === Arabic (ar) ===
  ktVoice("kt-ar", "Arabic", "Arabic", "male", "ar", "Standart (AR)", "Arab tilidagi asosiy ovoz."),
  ktVoice("kt-ar-news", "ArabicNews", "Arabic News", "male", "ar", "Diktor (AR)", "Rasmiy arabcha yangiliklar ovozi."),
  ktVoice("kt-ar-mother", "ArabicMother", "Arabic Mother", "female", "ar", "Iliq (AR)", "Samimiy arabcha ayol ovozi."),
  ktVoice("kt-ar-falconer", "ArabicFalconer", "Falconer (AR)", "male", "ar", "Hikoyachi (AR)", "Vazmin va chuqur arabcha erkak ovozi."),

  // === French (fr) ===
  ktVoice("kt-fr", "French", "French", "female", "fr", "Standart (FR)", "Fransuz tilidagi asosiy ovoz."),
  ktVoice("kt-fr-doc", "FrenchDocumentary", "Documentary (FR)", "male", "fr", "Hujjatli (FR)", "Hujjatli filmlar uchun fransuzcha ovoz."),
  ktVoice("kt-fr-teacher", "FrenchTeacher", "Teacher (FR)", "female", "fr", "Aniq (FR)", "Ta’lim va talaffuz uchun tiniq ovoz."),
  ktVoice("kt-fr-grandmere", "FrenchGrandmereRecette", "Grand-mère (FR)", "female", "fr", "Iliq (FR)", "Yumshoq va samimiy fransuzcha ovoz."),
  ktVoice("kt-fr-waiter", "FrenchWaiter", "Waiter (FR)", "male", "fr", "Suhbat (FR)", "Jonli va erkin fransuzcha erkak ovozi."),

  // === Italian (it) ===
  ktVoice("kt-it", "Italian", "Italian", "male", "it", "Standart (IT)", "Italyan tilidagi asosiy ovoz."),
  ktVoice("kt-it-nonna", "ItalianNonnaKitchen", "Nonna (IT)", "female", "it", "Iliq (IT)", "Samimiy italyan ayol ovozi."),
  ktVoice("kt-it-fashion", "ItalianFashionDesigner", "Designer (IT)", "female", "it", "Zamonaviy (IT)", "Ifodali va zamonaviy italyan ovozi."),
  ktVoice("kt-it-gondolier", "ItalianGondolier", "Gondolier (IT)", "male", "it", "Hikoyachi (IT)", "Quvnoq italyan erkak ovozi."),
  ktVoice("kt-it-opera", "ItalianOperaTenor", "Opera Tenor (IT)", "male", "it", "Dramatik (IT)", "Chuqur va ta’sirli italyan erkak ovozi."),
  ktVoice("kt-it-football", "ItalianFootballFan", "Football Fan (IT)", "male", "it", "Jo‘shqin (IT)", "Energiyaga boy italyan sharhlovchi."),

  // === Dutch (nl) ===
  ktVoice("kt-nl-weather", "DutchWeatherPresenter", "Weather (NL)", "female", "nl", "Diktor (NL)", "Golland tilida tiniq boshlovchi ovozi."),
  ktVoice("kt-nl-baker", "DutchBaker", "Baker (NL)", "male", "nl", "Do‘stona (NL)", "Samimiy golland erkak ovozi."),
  ktVoice("kt-nl-grandpa", "DutchGrandpaStory", "Opa Story (NL)", "male", "nl", "Hikoyachi (NL)", "Sokin golland hikoyachi ovozi."),
];

export const BUILTIN_VOICES: VoiceInfo[] = [...NAVOIY_VOICES, ...KITTENTTS_VOICES];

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
  return NAVOIY_VOICES.find((v) => v.id === id) ?? NAVOIY_VOICES[0];
}

export function resolveVoiceById(voices: VoiceInfo[], requestedId?: string): VoiceInfo {
  const normalized = (requestedId || "").trim();
  const mappedId = LEGACY_VOICE_MAP[normalized.toLowerCase()] || normalized;
  return (
    voices.find((v) => v.id === mappedId || v.providerVoiceId === mappedId) ??
    voices.find((v) => v.id === "hf-nilufar") ??
    voices[0] ??
    NAVOIY_VOICES[0]
  );
}
