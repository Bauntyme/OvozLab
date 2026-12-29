import { Client, handle_file } from "@gradio/client";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

export interface HfSpaceSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  emotion: EmotionKey;
  speed: number;
  config: ProviderConfig;
  referenceAudioUrl?: string;
}

function mapEmotionForNavoiy(emotion: EmotionKey): string {
  switch (emotion) {
    case "happy":
    case "laughs":
    case "joking":
    case "grateful":
      return "happy";
    case "excited":
    case "heroic":
      return "excited";
    case "surprised":
    case "curious":
      return "surprised";
    case "warm":
    case "empathetic":
    case "romantic":
    case "storyteller":
    case "monologue":
    case "persuasive":
      return "warm";
    case "whisper":
      return "whispers";
    case "sad":
    case "heartbroken":
    case "drama":
      return "sad";
    case "suspense":
    case "fearful":
    case "worried":
    case "confused":
    case "hurried":
      return "nervous";
    case "tired":
    case "elderly":
      return "tired";
    case "sceptical":
      return "sarcastic";
    case "angry":
    case "irritated":
      return "angry";
    case "calm":
    case "serious":
    case "neutral":
    default:
      return "calm";
  }
}

/**
 * Hugging Face ZeroGPU Space (hf-space/app.py) bilan @gradio/client orqali bog'lanadi.
 * Render'da 0% GPU yuklama — barcha AI sintez Hugging Face GPU serverida bajariladi!
 */
export async function synthesizeWithHfSpace(
  options: HfSpaceSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const rawUrl = options.config.hfSpaceUrl?.trim();
  if (!rawUrl) {
    throw new Error("HF_SPACE_URL sozlanmagan.");
  }

  const client = await Client.connect(rawUrl, {
    hf_token: options.config.hfToken ? (`hf_${options.config.hfToken.replace(/^hf_/, "")}` as `hf_${string}`) : undefined,
  });

  const refUrl = options.referenceAudioUrl || options.voice.referenceAudioUrl;
  const refPayload = refUrl ? handle_file(refUrl) : null;

  const result = await client.predict("/synthesize", [
    options.text,
    options.voice.providerVoiceId,
    mapEmotionForNavoiy(options.emotion),
    Math.max(0.7, Math.min(1.3, options.speed)),
    refPayload,
    options.config.hfSpaceApiSecret || "",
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
    const errMsg = typeof data[1] === "string" ? data[1] : "HF Space audio qaytarmadi.";
    throw new Error(errMsg);
  }

  const headers: Record<string, string> = {};
  if (options.config.hfToken) {
    headers.Authorization = `Bearer ${options.config.hfToken}`;
  }

  const res = await fetch(audioUrl, { headers });
  if (!res.ok) {
    throw new Error(`HF Space audio yuklab olishda xato: HTTP ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const contentType = res.headers.get("content-type") || "";
  const ext = contentType.includes("mpeg") || audioUrl.endsWith(".mp3") ? "mp3" : "wav";
  return { buffer: Buffer.from(arrayBuffer), ext };
}
