import { Client, handle_file } from "@gradio/client";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

export interface KittenTtsSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  emotion: EmotionKey;
  speed: number;
  config: ProviderConfig;
  referenceAudioUrl?: string;
}

function mapEmotionForKitten(emotion: EmotionKey): string {
  switch (emotion) {
    case "happy":
    case "laughs":
      return "joyful";
    case "excited":
      return "excited";
    case "warm":
      return "tender";
    case "calm":
      return "contemplative";
    case "serious":
      return "stern";
    case "sad":
      return "sad";
    case "angry":
      return "angry";
    case "surprised":
      return "surprised";
    case "whisper":
      return "contemplative";
    case "neutral":
    default:
      return "";
  }
}

export async function synthesizeWithKittenTts(
  options: KittenTtsSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const rawUrl = options.config.kittenTtsUrl?.trim();
  if (!rawUrl) {
    throw new Error("KITTENTTS_URL sozlanmagan. KittenTTS 2 worker havolasini Render Environment'ga qo\u2018ying.");
  }

  const client = await Client.connect(rawUrl, {
    hf_token: options.config.hfToken
      ? (`hf_${options.config.hfToken.replace(/^hf_/, "")}` as `hf_${string}`)
      : undefined,
  });

  const refUrl = options.referenceAudioUrl || options.voice.referenceAudioUrl;
  const refPayload = refUrl ? handle_file(refUrl) : null;
  const lang = options.voice.languages[0] || "en";
  const secret = options.config.kittenTtsApiSecret || options.config.hfSpaceApiSecret || "";

  const result = await client.predict("/synthesize", [
    options.text,
    options.voice.providerVoiceId,
    lang,
    mapEmotionForKitten(options.emotion),
    refPayload,
    secret,
  ]);

  const data = Array.isArray(result.data) ? result.data : [result.data];
  const fileOutput = data[0] as { url?: string; path?: string } | string | undefined;

  let audioUrl: string | undefined;
  if (typeof fileOutput === "string") {
    audioUrl = fileOutput;
  } else if (fileOutput && typeof fileOutput === "object" && fileOutput.url) {
    audioUrl = fileOutput.url;
  }

  if (!audioUrl) {
    const errMsg = typeof data[1] === "string" ? data[1] : "KittenTTS audio qaytarmadi.";
    throw new Error(errMsg);
  }

  const res = await fetch(audioUrl);
  if (!res.ok) {
    throw new Error(`KittenTTS audio yuklab olishda xato: HTTP ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const contentType = res.headers.get("content-type") || "";
  const ext = contentType.includes("mpeg") || audioUrl.endsWith(".mp3") ? "mp3" : "wav";
  return { buffer: Buffer.from(arrayBuffer), ext };
}
