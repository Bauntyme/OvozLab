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

export interface AudioTagItem {
  tag: string;
  labelUz: string;
  labelEn: string;
  emotion: string;
}

export interface DialogueLineDetail {
  speaker?: string;
  voiceId: string;
  voiceName: string;
  catalog?: VoiceCatalogId;
  providerUsed: ResolvedProviderId;
  modelUsed: string;
}

export interface GenerationItem {
  id: string;
  rawText: string;
  normalizedText: string;
  voiceId: string;
  voiceName: string;
  providerUsed: ResolvedProviderId;
  providersUsed?: ResolvedProviderId[];
  lineDetails?: DialogueLineDetail[];
  isMixed?: boolean;
  fromCache?: boolean;
  generationMs?: number;
  modelUsed: string;
  format: AudioFormat;
  durationMs: number;
  charCount: number;
  chunkCount: number;
  source: "web" | "mcp" | "api";
  fallbackUsed: boolean;
  fallbackReason?: string;
  audioUrl: string;
  createdAt: string;
}

export interface NormalizeResult {
  normalizedText: string;
  chunks: Array<{
    index: number;
    text: string;
    emotion: string;
    pauseAfterMs: number;
    charCount: number;
  }>;
  totalChars: number;
  estimatedDurationSec: number;
}

export interface RuleItem {
  id: string;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  caseSensitive: boolean;
  createdAt: string;
}

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt?: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  source: string;
  action: string;
  detail: string;
  actor: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email?: string;
  name: string;
  picture?: string;
  role: "admin" | "user";
}

export interface ProvidersResponse {
  providers: ProviderStatus[];
  audioTags: AudioTagItem[];
  database: "postgres" | "json";
  storage: "r2" | "local";
  mcpUrl: string;
  openApiUrl: string;
  audioTtlDays: number;
}
