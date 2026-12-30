import { normalizeApostrophes, type ApostropheProfile } from "./apostrophe.js";
import { cyrillicToLatin, detectScript, latinToCyrillic } from "./transliterate.js";
import { expandUzbekNumbers } from "./numbers.js";

export interface PronunciationRule {
  pattern: string;
  replacement: string;
  isRegex?: boolean;
  caseSensitive?: boolean;
}

export interface NormalizeOptions {
  apostropheProfile?: ApostropheProfile;
  scriptMode?: "auto" | "latin" | "cyrillic";
  expandNumbers?: boolean;
  expandAbbreviations?: boolean;
  stripUrls?: boolean;
  customRules?: PronunciationRule[];
}

export const DEFAULT_UZBEK_RULES: PronunciationRule[] = [
  { pattern: "O'zR", replacement: "O\u2018zbekiston Respublikasi" },
  { pattern: "O\u2018zR", replacement: "O\u2018zbekiston Respublikasi" },
  { pattern: "va h.k.", replacement: "va hokazo" },
  { pattern: "va sh.k.", replacement: "va shu kabilar" },
  { pattern: "v.h.k.", replacement: "va hokazo" },
  { pattern: "mas.", replacement: "masalan" },
  { pattern: "prof.", replacement: "professor" },
  { pattern: "akad.", replacement: "akademik" },
  { pattern: "dr.", replacement: "doktor" },
  { pattern: "tel.", replacement: "telefon" },
  { pattern: "m.f.y.", replacement: "mahalla fuqarolar yig\u2018ini" },
  { pattern: "t.y.", replacement: "tug\u2018ilgan yili" },
  { pattern: "AI", replacement: "ey ay", caseSensitive: true },
  { pattern: "API", replacement: "ey pi ay", caseSensitive: true },
  { pattern: "PDF", replacement: "pi di ef", caseSensitive: true },
  { pattern: "SMS", replacement: "es em es", caseSensitive: true },
  { pattern: "IT", replacement: "ay ti", caseSensitive: true },
  { pattern: "QR", replacement: "kyu ar", caseSensitive: true },
  { pattern: "USD", replacement: "dollar", caseSensitive: true },
  { pattern: "EUR", replacement: "yevro", caseSensitive: true },
  { pattern: "GBP", replacement: "funt sterling", caseSensitive: true },
  { pattern: "RUB", replacement: "rubl", caseSensitive: true },
  { pattern: "UZS", replacement: "so\u2018m", caseSensitive: true },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function applyPronunciationRules(text: string, rules: PronunciationRule[]): string {
  let out = text;
  for (const rule of rules) {
    if (!rule.pattern || rule.pattern.length > 120) continue;
    try {
      if (rule.isRegex) {
        const flags = rule.caseSensitive ? "g" : "gi";
        const rx = new RegExp(rule.pattern, flags);
        out = out.replace(rx, rule.replacement);
      } else {
        const flags = rule.caseSensitive ? "g" : "gi";
        const escaped = escapeRegex(rule.pattern);
        const startBound = /^\w/.test(rule.pattern) ? "(?<![A-Za-z0-9\\u0400-\\u04FF\\u2018\\u2019])" : "";
        const endBound = /\w$/.test(rule.pattern) ? "(?![A-Za-z0-9\\u0400-\\u04FF\\u2018\\u2019])" : "";
        const rx = new RegExp(`${startBound}${escaped}${endBound}`, flags);
        out = out.replace(rx, rule.replacement);
      }
    } catch {
      // Noto'g'ri regex bo'lsa butun normalizatsiyani yiqitmaymiz
    }
  }
  return out;
}

export function stripMarkdownAndNoise(text: string, stripUrls = true): string {
  let out = text;
  if (stripUrls) {
    out = out.replace(/https?:\/\/\S+/gi, " havola ");
    out = out.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, " elektron pochta ");
  }
  // Markdown belgilarini tozalash (**qalin**, *qiya*, `kod`, # sarlavha)
  out = out.replace(/```[\s\S]*?```/g, " ");
  out = out.replace(/`([^`]+)`/g, "$1");
  out = out.replace(/(\*\*|__)(.*?)\1/g, "$2");
  out = out.replace(/(\*|_)(.*?)\1/g, "$2");
  out = out.replace(/^#{1,6}\s+/gm, "");
  out = out.replace(/^\s*[-*•]\s+/gm, "");

  // Gapiring/TTS normalizatorini buzuvchi tasodifiy belgilar: \, qo'shtirnoqlar, №/#, &, ±, © va h.k.
  out = out.replace(/\\/g, "");
  out = out.replace(/[«»“”„"]/g, "");
  out = out.replace(/[№#]\s?(?=\d)/g, "raqam ");
  out = out.replace(/\s+&\s+/g, " va ");
  out = out.replace(/±/g, " plyus-minus ");
  out = out.replace(/≈/g, " taxminan ");
  out = out.replace(/[©®™§]/g, " ");
  out = out.replace(/\btel\s*:/gi, "telefon:");

  // Tirelarni tabiiy pauzaga moslashtirish (lekin 3–5 kabi son oraliqlari numbers.ts da ishlanadi)
  out = out.replace(/(?<!\d)\s*[—–]\s*(?!\d)/g, ", ");
  out = out.replace(/\s+-\s+/g, ", ");

  // Emoji va keraksiz maxsus belgilarni tozalash (lekin teglar [] va tinish belgilari qoladi)
  out = out.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ");

  // Takroriy bo'shliqlar va tinish belgilari
  out = out.replace(/[ \t]+/g, " ");
  out = out.replace(/\n{3,}/g, "\n\n");
  out = out.replace(/!{2,}/g, "!");
  out = out.replace(/\?{2,}/g, "?");
  out = out.replace(/\.{4,}/g, "...");
  return out.trim();
}

export function normalizeUzbekText(rawInput: string, options: NormalizeOptions = {}): string {
  const {
    apostropheProfile = "unicode",
    scriptMode = "auto",
    expandNumbers = true,
    expandAbbreviations = true,
    stripUrls = true,
    customRules = [],
  } = options;

  let text = stripMarkdownAndNoise(rawInput, stripUrls);
  const detected = detectScript(text);

  if (scriptMode === "latin" || (scriptMode === "auto" && (detected === "cyrillic" || detected === "mixed"))) {
    // Aralash yoki kirillcha matnni o'zbekcha lotinga keltirish — barcha dvigatellar eng toza o'qiydi
    text = cyrillicToLatin(text, "unicode");
  } else if (scriptMode === "cyrillic") {
    text = latinToCyrillic(text);
  } else {
    text = normalizeApostrophes(text, "unicode");
  }

  // Avval foydalanuvchi qoidalari, keyin standart qisqartmalar
  if (customRules.length > 0) {
    text = applyPronunciationRules(text, customRules);
  }
  if (expandAbbreviations) {
    text = applyPronunciationRules(text, DEFAULT_UZBEK_RULES);
  }

  // Raqamlar, sanalar, vaqt, valyuta, telefonlar
  if (expandNumbers && scriptMode !== "cyrillic") {
    text = expandUzbekNumbers(text);
  }

  // Oxirida provayderga kerakli apostrof profilini qo'llaymiz
  text = normalizeApostrophes(text, apostropheProfile);
  text = text
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .trim();
  return text;
}
