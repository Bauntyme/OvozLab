import { createHash } from "node:crypto";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { AudioFormat } from "./types.js";

export function computeCacheKey(payload: {
  text: string;
  voiceId: string;
  provider: string;
  model?: string;
  emotion?: EmotionKey | string;
  speed?: number;
  naturalPauses?: boolean;
  normalizeStyle?: string;
  stability?: number;
  similarityBoost?: number;
  format: AudioFormat;
  scriptMode?: string;
  normalizeText?: boolean;
}): string {
  const normalized = JSON.stringify({
    cv: 8, // B_studio clarity EQ (310Hz de-mud + 3.3kHz presence) + LAME q=0 + Opus 96k
    t: payload.text.trim(),
    v: payload.voiceId,
    p: payload.provider,
    m: payload.model ?? "",
    e: payload.emotion ?? "neutral",
    sp: Math.round((payload.speed ?? 1) * 100) / 100,
    np: Boolean(payload.naturalPauses),
    ns: payload.normalizeStyle ?? "literary",
    st: Math.round((payload.stability ?? 0.5) * 100) / 100,
    sb: Math.round((payload.similarityBoost ?? 0.75) * 100) / 100,
    f: payload.format,
    sm: payload.scriptMode ?? "auto",
    n: payload.normalizeText !== false,
  });
  return createHash("sha256").update(normalized).digest("hex");
}
