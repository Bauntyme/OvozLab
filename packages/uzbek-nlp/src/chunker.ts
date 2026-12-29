import { parseAudioTags, type EmotionKey } from "./audio-tags.js";
import { normalizeUzbekText, type NormalizeOptions } from "./normalizer.js";

export interface SpeechChunk {
  index: number;
  text: string;
  emotion: EmotionKey;
  elevenLabsTag?: string;
  pauseAfterMs: number;
  charCount: number;
}

export interface ChunkOptions extends NormalizeOptions {
  maxChars?: number;
  defaultEmotion?: EmotionKey;
  pauseScale?: number;
}

const UZBEK_CONJUNCTIONS =
  /\s+(?=(?:ammo|biroq|chunki|shuning uchun|lekin|agar|garchi|ya[\u2018\u2019']ni|hamda|shunga qaramay|aksincha|masalan|xususan)\b)/i;

function splitHardByWords(sentence: string, maxChars: number): string[] {
  const words = sentence.split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  let buf = "";

  for (const w of words) {
    if (!buf) {
      buf = w;
    } else if (buf.length + 1 + w.length <= maxChars) {
      buf += ` ${w}`;
    } else {
      parts.push(buf);
      buf = w;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

function splitLongClause(clause: string, maxChars: number): string[] {
  if (clause.length <= maxChars) return [clause.trim()];

  // 1. Nuqtali vergul / ikki nuqta
  const semiParts = clause.split(/(?<=[;:])\s+/).filter(Boolean);
  if (semiParts.length > 1) {
    return semiParts.flatMap((p) => splitLongClause(p, maxChars));
  }

  // 2. O'zbekcha bog'lovchilar oldidan
  const conjParts = clause.split(UZBEK_CONJUNCTIONS).filter(Boolean);
  if (conjParts.length > 1) {
    const merged: string[] = [];
    let buf = "";
    for (const part of conjParts) {
      if (!buf) buf = part;
      else if (buf.length + 1 + part.length <= maxChars) buf += ` ${part}`;
      else {
        merged.push(...splitLongClause(buf, maxChars));
        buf = part;
      }
    }
    if (buf) merged.push(...splitLongClause(buf, maxChars));
    return merged;
  }

  // 3. Vergul bo'ylab
  const commaParts = clause.split(/(?<=,)\s+/).filter(Boolean);
  if (commaParts.length > 1) {
    const merged: string[] = [];
    let buf = "";
    for (const part of commaParts) {
      if (!buf) buf = part;
      else if (buf.length + 1 + part.length <= maxChars) buf += ` ${part}`;
      else {
        merged.push(...splitHardByWords(buf, maxChars));
        buf = part;
      }
    }
    if (buf) merged.push(...splitHardByWords(buf, maxChars));
    return merged;
  }

  // 4. Oxirgi chora: hech qachon so'z o'rtasidan kesmaymiz
  return splitHardByWords(clause, maxChars);
}

/**
 * Murakkab va uzoq o'zbekcha matnlarni nafas olish va intonatsiya joylaridan
 * tabiiy chunk'larga bo'ladi.
 */
export function buildSpeechPlan(rawInput: string, options: ChunkOptions = {}): {
  normalizedText: string;
  chunks: SpeechChunk[];
  totalChars: number;
  estimatedDurationSec: number;
} {
  const maxChars = Math.max(80, options.maxChars ?? 360);
  const pauseScale = Math.max(0.4, Math.min(2.0, options.pauseScale ?? 1.0));
  const defaultEmotion = options.defaultEmotion ?? "neutral";

  // Paragraflarni saqlab turib audio teglarni ajratamiz
  const paragraphs = rawInput
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: SpeechChunk[] = [];
  let normalizedParts: string[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const isLastParagraph = pIdx === paragraphs.length - 1;
    const segments = parseAudioTags(paragraphs[pIdx], defaultEmotion);

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      const isLastSegInPara = sIdx === segments.length - 1;
      const normalized = normalizeUzbekText(seg.text, options);
      if (!normalized) continue;
      normalizedParts.push(normalized);

      // Gaplar bo'yicha ajratish (. ! ? …)
      const sentences = normalized.split(/(?<=[.!?…])\s+/).filter(Boolean);
      const pieces: string[] = [];
      let buffer = "";

      for (const sentence of sentences) {
        if (sentence.length > maxChars) {
          if (buffer) {
            pieces.push(buffer);
            buffer = "";
          }
          pieces.push(...splitLongClause(sentence, maxChars));
          continue;
        }
        if (!buffer) {
          buffer = sentence;
        } else if (buffer.length + 1 + sentence.length <= maxChars) {
          buffer += ` ${sentence}`;
        } else {
          pieces.push(buffer);
          buffer = sentence;
        }
      }
      if (buffer) pieces.push(buffer);

      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i].trim();
        if (!piece) continue;
        const isLastPiece = i === pieces.length - 1;

        let pauseAfterMs = 260;
        if (isLastPiece && seg.pauseAfterMs > 0) {
          pauseAfterMs = seg.pauseAfterMs;
        } else if (isLastPiece && isLastSegInPara && !isLastParagraph) {
          pauseAfterMs = 520;
        } else if (/[!?…]$/.test(piece)) {
          pauseAfterMs = 340;
        } else if (/[;:,]$/.test(piece)) {
          pauseAfterMs = 190;
        }

        if (isLastParagraph && isLastSegInPara && isLastPiece && seg.pauseAfterMs === 0) {
          pauseAfterMs = 0;
        }

        chunks.push({
          index: chunks.length,
          text: piece,
          emotion: seg.emotion,
          elevenLabsTag: seg.elevenLabsTag,
          pauseAfterMs: Math.round(pauseAfterMs * pauseScale),
          charCount: piece.length,
        });
      }
    }
  }

  const normalizedText = normalizedParts.join("\n\n");
  const totalChars = chunks.reduce((sum, c) => sum + c.charCount, 0);
  const pauseSec = chunks.reduce((sum, c) => sum + c.pauseAfterMs, 0) / 1000;
  // O'zbekcha o'rtacha nutq tezligi: ~13.5 belgi / soniya
  const estimatedDurationSec = Math.max(
    chunks.length > 0 ? 1 : 0,
    Math.round((totalChars / 13.5 + pauseSec) * 10) / 10
  );

  return { normalizedText, chunks, totalChars, estimatedDurationSec };
}
