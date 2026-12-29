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
  | "angry";

export interface ParsedSegment {
  text: string;
  emotion: EmotionKey;
  pauseAfterMs: number;
  elevenLabsTag?: string;
}

const TAG_TO_EMOTION: Record<string, { emotion: EmotionKey; elevenLabsTag?: string }> = {
  xursand: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  quvnoq: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  happy: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  cheerful: { emotion: "happy", elevenLabsTag: "[cheerful]" },
  kulib: { emotion: "laughs", elevenLabsTag: "[laughs]" },
  laughs: { emotion: "laughs", elevenLabsTag: "[laughs]" },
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
  oddiy: { emotion: "neutral" },
  neutral: { emotion: "neutral" },
};

export const AVAILABLE_AUDIO_TAGS = [
  { tag: "[xursand]", labelUz: "Xursand", labelEn: "Cheerful", emotion: "happy" as EmotionKey },
  { tag: "[iliq]", labelUz: "Iliq / Mehribon", labelEn: "Warm", emotion: "warm" as EmotionKey },
  { tag: "[sokin]", labelUz: "Sokin", labelEn: "Calm", emotion: "calm" as EmotionKey },
  { tag: "[jiddiy]", labelUz: "Jiddiy", labelEn: "Serious", emotion: "serious" as EmotionKey },
  { tag: "[pichirlab]", labelUz: "Pichirlab", labelEn: "Whisper", emotion: "whisper" as EmotionKey },
  { tag: "[kulib]", labelUz: "Kulib", labelEn: "Laughs", emotion: "laughs" as EmotionKey },
  { tag: "[hayratda]", labelUz: "Hayratda", labelEn: "Surprised", emotion: "surprised" as EmotionKey },
  { tag: "[xafa]", labelUz: "Xafa", labelEn: "Sad", emotion: "sad" as EmotionKey },
  { tag: "[pauza: 0.8s]", labelUz: "Pauza 0.8s", labelEn: "Pause 0.8s", emotion: "neutral" as EmotionKey },
  { tag: "[pauza: 1.5s]", labelUz: "Pauza 1.5s", labelEn: "Pause 1.5s", emotion: "neutral" as EmotionKey },
];

/**
 * [xursand], [pichirlab], [pauza: 0.8s] kabi teglarni ajratib beradi.
 * Teg hech qachon ovozli o'qib yuborilmaydi!
 */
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

    const mapped = TAG_TO_EMOTION[token];
    if (mapped) {
      pushText(before, 0);
      currentEmotion = mapped.emotion;
      currentTag = mapped.elevenLabsTag;
    } else {
      // Noma'lum [matn] teglarini xavfsiz olib tashlamasdan qoldiramiz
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
