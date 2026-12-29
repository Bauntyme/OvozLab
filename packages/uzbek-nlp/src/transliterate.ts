import { normalizeApostrophes, type ApostropheProfile } from "./apostrophe.js";

export type ScriptKind = "latin" | "cyrillic" | "mixed";

const CYR_VOWELS = new Set(["а", "е", "ё", "и", "о", "у", "э", "ю", "я", "ў"]);

const CYR_TO_LAT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "x",
  ч: "ch",
  ш: "sh",
  ъ: "\u2019",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  ў: "o\u2018",
  қ: "q",
  ғ: "g\u2018",
  ҳ: "h",
};

const LAT_DIGRAPHS: Array<[string, string]> = [
  ["o\u2018", "ў"],
  ["g\u2018", "ғ"],
  ["sh", "ш"],
  ["ch", "ч"],
  ["yo", "ё"],
  ["yu", "ю"],
  ["ya", "я"],
  ["ye", "е"],
];

const LAT_SINGLE: Record<string, string> = {
  a: "а",
  b: "б",
  d: "д",
  e: "э",
  f: "ф",
  g: "г",
  h: "ҳ",
  i: "и",
  j: "ж",
  k: "к",
  l: "л",
  m: "м",
  n: "н",
  o: "о",
  p: "п",
  q: "қ",
  r: "р",
  s: "с",
  t: "т",
  u: "у",
  v: "в",
  x: "х",
  y: "й",
  z: "з",
  c: "с",
  w: "в",
  "\u2019": "ъ",
};

function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

function applyCase(source: string, mapped: string, nextChar?: string): string {
  if (!mapped) return "";
  if (!isUpper(source)) return mapped;
  if (nextChar && isUpper(nextChar)) {
    return mapped.toUpperCase();
  }
  return mapped[0].toUpperCase() + mapped.slice(1);
}

export function detectScript(text: string): ScriptKind {
  const cyrMatches = text.match(/[\u0400-\u04FF]/g)?.length ?? 0;
  const latMatches = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (cyrMatches > 0 && latMatches === 0) return "cyrillic";
  if (latMatches > 0 && cyrMatches === 0) return "latin";
  if (cyrMatches === 0 && latMatches === 0) return "latin";
  const ratio = cyrMatches / (cyrMatches + latMatches);
  if (ratio >= 0.85) return "cyrillic";
  if (ratio <= 0.15) return "latin";
  return "mixed";
}

export function cyrillicToLatin(
  input: string,
  apostropheProfile: ApostropheProfile = "unicode"
): string {
  const chars = Array.from(input);
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const lower = ch.toLowerCase();
    const prev = i > 0 ? chars[i - 1].toLowerCase() : "";
    const next = i + 1 < chars.length ? chars[i + 1] : undefined;
    const isWordStart = i === 0 || !/[\u0400-\u04FFA-Za-z]/.test(chars[i - 1]);

    if (lower === "е") {
      const mapped = isWordStart || CYR_VOWELS.has(prev) || prev === "ъ" || prev === "ь" ? "ye" : "e";
      out += applyCase(ch, mapped, next);
      continue;
    }

    if (lower === "ц") {
      const prevIsVowel = CYR_VOWELS.has(prev);
      const mapped = prevIsVowel ? "ts" : "s";
      out += applyCase(ch, mapped, next);
      continue;
    }

    if (lower === "с" && next?.toLowerCase() === "ҳ") {
      out += applyCase(ch, "s\u2019", next);
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(CYR_TO_LAT, lower)) {
      out += applyCase(ch, CYR_TO_LAT[lower], next);
    } else {
      out += ch;
    }
  }

  return normalizeApostrophes(out, apostropheProfile);
}

export function latinToCyrillic(input: string): string {
  const normalized = normalizeApostrophes(input, "unicode");
  const chars = Array.from(normalized);
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const lower = ch.toLowerCase();
    const next = i + 1 < chars.length ? chars[i + 1] : "";
    const nextLower = next.toLowerCase();
    const pair = lower + nextLower;
    const prev = i > 0 ? chars[i - 1] : "";
    const isWordStart = i === 0 || !/[A-Za-z\u0400-\u04FF\u2018\u2019]/.test(prev);

    const digraph = LAT_DIGRAPHS.find(([lat]) => lat === pair);
    if (digraph) {
      out += applyCase(ch, digraph[1], chars[i + 2]);
      i++;
      continue;
    }

    // So'z boshida/undoshdan keyin 'e' => 'э' yoki 'е'
    if (lower === "e") {
      const mapped = isWordStart || prev === "\u2019" ? "э" : "е";
      out += applyCase(ch, mapped, next);
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(LAT_SINGLE, lower)) {
      out += applyCase(ch, LAT_SINGLE[lower], next);
    } else {
      out += ch;
    }
  }

  return out;
}
