import type { EmotionKey, PronunciationRule } from "@ovozlab/uzbek-nlp";

export type ProviderId = "auto" | "gapiring" | "hf_space" | "elevenlabs";
export type ResolvedProviderId = "gapiring" | "hf_space" | "elevenlabs";
export type VoiceCatalogId = "gapiring_uz" | "navoiy_uz" | "elevenlabs";
export type AudioFormat = "mp3" | "wav" | "ogg";
export type VoiceGender = "female" | "male";

export interface VoiceInfo {
  id: string;
  provider: ResolvedProviderId;
  providerVoiceId: string;
  catalog?: VoiceCatalogId;
  name: string;
  gender: VoiceGender;
  ageLabelUz: string;
  styleLabelUz: string;
  descriptionUz: string;
  languages: string[];
  supportsEmotions: boolean;
  isCloned: boolean;
  previewUrl?: string;
  /** Klonlangan ovoz uchun reference audio yo'li/URL */
  referenceAudioUrl?: string;
  /** Gapiring v2 role/manner/marks */
  gapiringRole?: "narrator" | "operator" | "assistant" | "assistant_formal" | "emotional";
  gapiringManner?: string;
  gapiringSerious?: boolean;
  gapiringPace?: "slow" | "fast";
}

export interface SynthesizeRequest {
  text: string;
  voiceId: string;
  provider?: ProviderId;
  model?: string;
  emotion?: EmotionKey;
  speed?: number; // 0.7 - 1.3
  /** Gapiring v2 uchun jonli inson pauzalari/to'xtashlari (assistant hesitant=True) */
  naturalPauses?: boolean;
  /** Gapiring v2 matn normalizatsiya uslubi */
  normalizeStyle?: "literary" | "conversational";
  stability?: number; // 0 - 1 (ElevenLabs)
  similarityBoost?: number; // 0 - 1 (ElevenLabs)
  format?: AudioFormat;
  normalizeText?: boolean;
  scriptMode?: "auto" | "latin" | "cyrillic";
  pauseScale?: number;
  customRules?: PronunciationRule[];
  referenceAudioUrl?: string;
}

export interface DialogueLineDetail {
  speaker?: string;
  voiceId: string;
  voiceName: string;
  catalog?: VoiceCatalogId;
  providerUsed: ResolvedProviderId;
  modelUsed: string;
}

export interface SynthesizeResult {
  audioBuffer: Buffer;
  format: AudioFormat;
  mimeType: string;
  durationMs: number;
  normalizedText: string;
  chunkCount: number;
  charCount: number;
  providerUsed: ResolvedProviderId;
  providersUsed?: ResolvedProviderId[];
  lineDetails?: DialogueLineDetail[];
  modelUsed: string;
  voiceId: string;
  voiceName: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  cacheKey: string;
  fromCache: boolean;
}

export interface DialogueLineInput {
  speaker?: string;
  voiceId: string;
  provider?: ProviderId;
  text: string;
  emotion?: EmotionKey;
  pauseAfterMs?: number;
}

export interface SynthesizeDialogueRequest {
  lines: DialogueLineInput[];
  provider?: ProviderId;
  model?: string;
  format?: AudioFormat;
  normalizeText?: boolean;
  scriptMode?: "auto" | "latin" | "cyrillic";
  speed?: number;
  customRules?: PronunciationRule[];
}

export interface ProviderConfig {
  defaultProvider: ProviderId;
  gapiringEnabled?: boolean;
  gapiringPython?: string;
  gapiringModel?: "edge" | "large" | "nano";
  gapiringScriptPath?: string;
  /** Masofaviy tezkor Gapiring worker (masalan, HF CPU Basic 2 vCPU / 16 GB RAM) */
  gapiringWorkerUrl?: string;
  gapiringWorkerSecret?: string;
  gapiringRemoteFallback?: boolean;
  hfSpaceUrl?: string;
  hfToken?: string;
  hfSpaceApiSecret?: string;
  elevenLabsApiKey?: string;
  ffmpegPath?: string;
}

export interface ProviderStatus {
  id: ResolvedProviderId;
  name: string;
  configured: boolean;
  descriptionUz: string;
  costLabelUz: string;
  supportsCloning: boolean;
  supportsEmotions: boolean;
}

export const FORMAT_META: Record<AudioFormat, { mimeType: string; ext: string }> = {
  mp3: { mimeType: "audio/mpeg", ext: "mp3" },
  wav: { mimeType: "audio/wav", ext: "wav" },
  ogg: { mimeType: "audio/ogg", ext: "ogg" },
};

export const ELEVENLABS_UZBEK_MODELS = [
  "eleven_v4",
  "eleven_v4_turbo",
  "eleven_v3",
  "eleven_flash_v2_5",
] as const;
