const ONES = [
  "",
  "bir",
  "ikki",
  "uch",
  "to\u2018rt",
  "besh",
  "olti",
  "yetti",
  "sakkiz",
  "to\u2018qqiz",
];

const TENS = [
  "",
  "o\u2018n",
  "yigirma",
  "o\u2018ttiz",
  "qirq",
  "ellik",
  "oltmish",
  "yetmish",
  "sakson",
  "to\u2018qson",
];

const SCALES = ["", "ming", "million", "milliard", "trillion"];

const MONTHS_UZ: Record<number, string> = {
  1: "yanvar",
  2: "fevral",
  3: "mart",
  4: "aprel",
  5: "may",
  6: "iyun",
  7: "iyul",
  8: "avgust",
  9: "sentabr",
  10: "oktabr",
  11: "noyabr",
  12: "dekabr",
};

function threeDigitsToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const tens = Math.floor(rest / 10);
  const ones = rest % 10;

  if (hundreds > 0) {
    // Jonli o'zbek tilida "bir yuz ellik" emas, "yuz ellik" deyiladi
    parts.push(hundreds === 1 ? "yuz" : `${ONES[hundreds]} yuz`);
  }
  if (tens > 0) parts.push(TENS[tens]);
  if (ones > 0) parts.push(ONES[ones]);
  return parts.join(" ");
}

export function integerToUzbek(raw: number | bigint): string {
  let n = typeof raw === "bigint" ? raw : BigInt(Math.trunc(raw));
  if (n === 0n) return "nol";

  const negative = n < 0n;
  if (negative) n = -n;

  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }

  if (groups.length > SCALES.length) {
    return Array.from(String(raw))
      .map((d) => (d === "-" ? "minus" : ONES[Number(d)] || "nol"))
      .join(" ");
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const scale = SCALES[i];
    // Jonli o'zbek tilida "bir ming ikki yuz" emas, "ming ikki yuz" deyiladi
    if (i === 1 && g === 1 && parts.length === 0) {
      parts.push("ming");
      continue;
    }
    const words = threeDigitsToWords(g);
    parts.push(scale ? `${words} ${scale}` : words);
  }

  return negative ? `minus ${parts.join(" ")}` : parts.join(" ");
}

export function decimalToUzbek(numStr: string): string {
  const cleaned = numStr.replace(/[\s_]/g, "").replace(",", ".");
  if (!cleaned.includes(".")) {
    return integerToUzbek(BigInt(cleaned.replace(/[^0-9-]/g, "") || "0"));
  }
  const [intPart, fracRaw] = cleaned.split(".");
  const fracPart = fracRaw.replace(/0+$/, "");
  const intWords = integerToUzbek(BigInt(intPart || "0"));
  if (!fracPart) return intWords;

  const fracLen = fracPart.length;
  const denom =
    fracLen === 1
      ? "o\u2018ndan"
      : fracLen === 2
        ? "yuzdan"
        : fracLen === 3
          ? "mingdan"
          : "";

  if (denom) {
    return `${intWords} butun ${denom} ${integerToUzbek(BigInt(fracPart))}`;
  }
  const digitWords = Array.from(fracPart)
    .map((d) => (d === "0" ? "nol" : ONES[Number(d)]))
    .join(" ");
  return `${intWords} butun ${digitWords}`;
}

export function ordinalToUzbek(n: number | bigint): string {
  const base = integerToUzbek(n);
  const lastChar = base.slice(-1);
  if (/[aeiou\u2018]$/.test(lastChar)) {
    return `${base}nchi`;
  }
  return `${base}inchi`;
}

export function phoneToUzbek(phone: string): string {
  const hasPlus = phone.trim().startsWith("+");
  const groups = phone
    .replace(/^\+/, "")
    .split(/[\s\-()]+/)
    .filter(Boolean);

  const spoken = groups.map((g) => {
    if (!/^\d+$/.test(g)) return g;
    if (g.length <= 3) {
      if (g.startsWith("0")) {
        return Array.from(g)
          .map((d) => (d === "0" ? "nol" : ONES[Number(d)]))
          .join(" ");
      }
      return integerToUzbek(BigInt(g));
    }
    return Array.from(g)
      .map((d) => (d === "0" ? "nol" : ONES[Number(d)]))
      .join(" ");
  });

  return hasPlus ? `plyus ${spoken.join(", ")}` : spoken.join(", ");
}

export function expandUzbekNumbers(text: string): string {
  let out = text;

  // Telefon raqamlar: +998 90 123 45 67
  out = out.replace(
    /\+998[\s\-]?\(?\d{2}\)?[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}\b/g,
    (m) => phoneToUzbek(m)
  );

  // Bank karta raqamlari: 8600 1234 5678 9012 (to'rtlik guruhlarda juft o'qiladi)
  out = out.replace(
    /\b(\d{4})[\s-](\d{4})[\s-](\d{4})[\s-](\d{4})\b/g,
    (_m, g1: string, g2: string, g3: string, g4: string) => {
      const pair = (d: string) =>
        d[0] === "0"
          ? `nol ${d[1] === "0" ? "nol" : integerToUzbek(Number(d[1]))}`
          : integerToUzbek(Number(d));
      return [g1, g2, g3, g4].map((g) => `${pair(g.slice(0, 2))} ${pair(g.slice(2))}`).join(", ");
    }
  );

  // Sanalar: 29.12.2026 yoki 29/12/2026
  out = out.replace(
    /\b(\d{1,2})[./](\d{1,2})[./](19\d{2}|20\d{2})\b/g,
    (match, dStr: string, mStr: string, yStr: string) => {
      const d = Number(dStr);
      const m = Number(mStr);
      const y = Number(yStr);
      if (d < 1 || d > 31 || m < 1 || m > 12) return match;
      return `${ordinalToUzbek(d)} ${MONTHS_UZ[m]}, ${ordinalToUzbek(y)} yil`;
    }
  );

  // Vaqt: "soat 15:30 da", "09:05 da", "00:30", "21:00" — gapiring 01-09 daqiqada qulamasligi uchun to'liq ochamiz
  out = out.replace(
    /\b(?:soat\s+)?([01]?\d|2[0-3]):([0-5]\d)(?:\s*(dan|da|gacha)\b)?/gi,
    (_match, hStr: string, mStr: string, suffix?: string) => {
      const h = Number(hStr);
      const m = Number(mStr);
      const hourWord = integerToUzbek(h);
      const sfx = suffix ? suffix.toLowerCase() : "";
      if (m === 0) return sfx ? `soat ${hourWord}${sfx}` : `soat ${hourWord}`;
      const minWord = integerToUzbek(m);
      if (sfx) {
        const minSpoken = m < 10 ? `nol ${minWord}` : minWord;
        return `soat ${hourWord} ${minSpoken}${sfx}`;
      }
      return `soat ${hourWord}dan ${minWord} daqiqa o\u2018tdi`;
    }
  );

  // Harorat: -15°C, +25°C, 25°C, 36.6°
  out = out.replace(
    /(?<![A-Za-z0-9])([+-])?\s*(\d+(?:[.,]\d+)?)\s*°\s*(C)?\b/gi,
    (_m, sign: string | undefined, n: string, cUnit: string | undefined) => {
      const prefix = sign === "-" ? "minus " : sign === "+" ? "plyus " : "";
      return `${prefix}${decimalToUzbek(n)} ${cUnit ? "daraja Selsiy" : "daraja"}`;
    }
  );
  out = out.replace(/°/g, " daraja ");

  // Valyutalar: $1,250.50 | €200 | £50 | ₽1000 | ₸5000 | ¥500 | 150 000 so'm | 100 USD/EUR/UZS/RUB/GBP/KZT/JPY
  const formatCurrency = (
    whole: string,
    cents: string | undefined,
    mainUnit: string,
    subUnit?: string
  ) => {
    const cleanWhole = whole.replace(/[\s,]/g, "");
    const main = `${integerToUzbek(BigInt(cleanWhole))} ${mainUnit}`;
    if (!cents || Number(cents) === 0 || !subUnit) return main;
    return `${main} ${integerToUzbek(BigInt(cents))} ${subUnit}`;
  };

  const numGroup = "(\\d{1,3}(?:[,\\s]\\d{3})+|\\d+)";
  out = out.replace(new RegExp(`\\$\\s*${numGroup}(?:\\.(\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "dollar", "sent")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:\\.(\\d{1,2}))?\\s*\\$`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "dollar", "sent")
  );
  out = out.replace(new RegExp(`€\\s*${numGroup}(?:[.,](\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "yevro", "sent")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:[.,](\\d{1,2}))?\\s*€`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "yevro", "sent")
  );
  out = out.replace(new RegExp(`£\\s*${numGroup}(?:[.,](\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "funt sterling", "pens")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:[.,](\\d{1,2}))?\\s*£`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "funt sterling", "pens")
  );
  out = out.replace(new RegExp(`₽\\s*${numGroup}(?:[.,](\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "rubl", "kopeyka")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:[.,](\\d{1,2}))?\\s*₽`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "rubl", "kopeyka")
  );
  out = out.replace(new RegExp(`₸\\s*${numGroup}(?:[.,](\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "tenge")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:[.,](\\d{1,2}))?\\s*₸`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "tenge")
  );
  out = out.replace(new RegExp(`¥\\s*${numGroup}(?:[.,](\\d{1,2}))?`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "iyena")
  );
  out = out.replace(new RegExp(`\\b${numGroup}(?:[.,](\\d{1,2}))?\\s*¥`, "g"), (_m, w: string, c?: string) =>
    formatCurrency(w, c, "iyena")
  );

  out = out.replace(
    /\b(\d{1,3}(?:[\s,]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(so[\u2018\u2019']m|sum|UZS)\b/gi,
    (_m, whole: string, tiyin?: string) => formatCurrency(whole, tiyin, "so\u2018m", "tiyin")
  );
  out = out.replace(
    /\b(\d{1,3}(?:[\s,]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(USD|EUR|GBP|RUB|KZT|JPY)\b/gi,
    (_m, whole: string, cents: string | undefined, code: string) => {
      const upper = code.toUpperCase();
      if (upper === "USD") return formatCurrency(whole, cents, "dollar", "sent");
      if (upper === "EUR") return formatCurrency(whole, cents, "yevro", "sent");
      if (upper === "GBP") return formatCurrency(whole, cents, "funt sterling", "pens");
      if (upper === "RUB") return formatCurrency(whole, cents, "rubl", "kopeyka");
      if (upper === "KZT") return formatCurrency(whole, cents, "tenge");
      return formatCurrency(whole, cents, "iyena");
    }
  );

  // Tartib sonlar: 2026-yil, 1-o'rin, 2-bosqich, 5-sinf, 100-marta
  out = out.replace(
    /\b(\d{1,6})-(yil|oy|kun|o[\u2018']rin|sinf|bosqich|qism|dars|bob|bet|sahifa|qavat|uy|marta|sentabr|oktabr|noyabr|dekabr|yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|chi|nchi|inchi)\b/gi,
    (_m, numStr: string, suffix: string) => {
      const s = suffix.toLowerCase();
      if (s === "chi" || s === "nchi" || s === "inchi") {
        return ordinalToUzbek(BigInt(numStr));
      }
      return `${ordinalToUzbek(BigInt(numStr))} ${suffix}`;
    }
  );

  // Foizlar: 50% yoki 3.5%
  out = out.replace(/\b(\d+(?:[.,]\d+)?)\s*%/g, (_m, n: string) => `${decimalToUzbek(n)} foiz`);

  // O'lchov birliklari (kasr va butun sonlardan OLDIN)
  const unitMap: Array<[RegExp, string]> = [
    [/\b(\d+(?:[.,]\d+)?)\s*(?:m²|m2|kv\.?\s*m\b\.?)/gi, "kvadrat metr"],
    [/\b(\d+(?:[.,]\d+)?)\s*(?:Mbit\/s|Mb\/s|Mbps)\b/gi, "megabit sekund"],
    [/\b(\d+(?:[.,]\d+)?)\s*(?:Gbit\/s|Gbps)\b/gi, "gigabit sekund"],
    [/\b(\d+(?:[.,]\d+)?)\s*km\/(?:soat|h)\b/gi, "kilometr soatiga"],
    [/\b(\d+(?:[.,]\d+)?)\s*m\/s\b/gi, "metr sekundiga"],
    [/\b(\d+(?:[.,]\d+)?)\s*mln\b/gi, "million"],
    [/\b(\d+(?:[.,]\d+)?)\s*mlrd\b/gi, "milliard"],
    [/\b(\d+(?:[.,]\d+)?)\s*km\b/gi, "kilometr"],
    [/\b(\d+(?:[.,]\d+)?)\s*kg\b/gi, "kilogramm"],
    [/\b(\d+(?:[.,]\d+)?)\s*sm\b/gi, "santimetr"],
    [/\b(\d+(?:[.,]\d+)?)\s*mm\b/gi, "millimetr"],
    [/\b(\d+(?:[.,]\d+)?)\s*GB\b/g, "gigabayt"],
    [/\b(\d+(?:[.,]\d+)?)\s*MB\b/g, "megabayt"],
    [/\b(\d+(?:[.,]\d+)?)\s*TB\b/g, "terabayt"],
  ];
  for (const [regex, unit] of unitMap) {
    out = out.replace(regex, (_m, n: string) => `${decimalToUzbek(n)} ${unit}`);
  }

  // O'lchamlar: 3x4 m / 10×20 sm
  out = out.replace(
    /\b(\d{1,4})\s*[×x]\s*(\d{1,4})(?:\s*(m|sm|mm|km)\b)?/g,
    (_m, a: string, b: string, u?: string) => {
      const unitWord =
        u === "m" ? " metr" : u === "sm" ? " santimetr" : u === "mm" ? " millimetr" : u === "km" ? " kilometr" : "";
      return `${integerToUzbek(Number(a))}ga ${integerToUzbek(Number(b))}${unitWord}`;
    }
  );

  // Oddiy kasrlar: 1/2 -> ikkidan bir, 3/4 -> to'rtdan uch
  out = out.replace(
    /(?<![\d/])(\d{1,2})\s*\/\s*(\d{1,3})(?![\d/])/g,
    (_m, num: string, den: string) => `${integerToUzbek(Number(den))}dan ${integerToUzbek(Number(num))}`
  );

  // Oraliq sonlar: 3–5 kun -> uch-besh kun
  out = out.replace(
    /\b(\d+)\s*[–-]\s*(\d+)\b/g,
    (_m, a: string, b: string) => `${integerToUzbek(BigInt(a))}-${integerToUzbek(BigInt(b))}`
  );

  // Bo'sh joy bilan ajratilgan minglik sonlar: 150 000 -> yuz ellik ming
  out = out.replace(/\b\d{1,3}(?:\s\d{3})+\b/g, (m) =>
    integerToUzbek(BigInt(m.replace(/\s/g, "")))
  );

  // Manfiy sonlar (so'z/chiziqcha ichida emas): -15 -> minus o'n besh
  out = out.replace(
    /(?<=^|[\s(\[,;:])-(\d+(?:[.,]\d+)?)\b/g,
    (_m, n: string) => `minus ${decimalToUzbek(n)}`
  );

  // Vergulli o'nlik yoki butun sonlar: 3.14, 1,250, 42
  out = out.replace(/\b\d{1,3}(?:,\d{3})+\b/g, (m) =>
    integerToUzbek(BigInt(m.replace(/,/g, "")))
  );
  out = out.replace(/\b\d+[.,]\d+\b/g, (m) => decimalToUzbek(m));
  out = out.replace(/\b\d+\b/g, (m) => {
    try {
      return integerToUzbek(BigInt(m));
    } catch {
      return m;
    }
  });

  return out;
}
