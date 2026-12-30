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
    cv: 5, // uzbek-nlp to'liq pre-normalization: € / °C / 09:05 / karta / \ / O'zR / inglizcha brendlar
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
