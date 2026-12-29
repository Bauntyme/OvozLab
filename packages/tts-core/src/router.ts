import { buildSpeechPlan, type SpeechChunk } from "@ovozlab/uzbek-nlp";
import { stitchAndMasterAudio, type AudioSegmentBuffer } from "./audio-pipeline.js";
import { computeCacheKey } from "./cache.js";
import { synthesizeWithEdgeTts } from "./providers/edge-tts.js";
import { synthesizeWithElevenLabs, validateElevenLabsModelForUzbek } from "./providers/elevenlabs.js";
import { synthesizeWithHfSpace } from "./providers/hf-space.js";
import {
  FORMAT_META,
  type AudioFormat,
  type ProviderConfig,
  type ProviderId,
  type ProviderStatus,
  type ResolvedProviderId,
  type SynthesizeDialogueRequest,
  type SynthesizeRequest,
  type SynthesizeResult,
  type VoiceInfo,
} from "./types.js";
import { BUILTIN_VOICES, findFallbackEdgeVoice, findFallbackHfVoice } from "./voices.js";

/**
 * HF ZeroGPU kvotasini tejash uchun bir xil hissiyotli qo'shni chunk'larni
 * bitta chaqiruvga birlashtiradi (maxChars ~450).
 */
function batchChunksForGpu(chunks: SpeechChunk[], maxChars = 450): SpeechChunk[] {
  const batched: SpeechChunk[] = [];
  for (const chunk of chunks) {
    const prev = batched[batched.length - 1];
    if (
      prev &&
      prev.emotion === chunk.emotion &&
      prev.pauseAfterMs <= 450 &&
      prev.text.length + 1 + chunk.text.length <= maxChars
    ) {
      prev.text = `${prev.text} ${chunk.text}`;
      prev.charCount = prev.text.length;
      prev.pauseAfterMs = chunk.pauseAfterMs;
    } else {
      batched.push({ ...chunk });
    }
  }
  return batched;
}

export function getProviderStatuses(config: ProviderConfig): ProviderStatus[] {
  return [
    {
      id: "hf_space",
      name: "Hugging Face ZeroGPU",
      configured: Boolean(config.hfSpaceUrl?.trim()),
      descriptionUz: "O\u2018zingizning HF ZeroGPU Space (Navoiy TTS / Sayro / Chatterbox) — 100% bulutda, laptop o\u2018chiq bo\u2018lsa ham ishlaydi.",
      costLabelUz: "Bepul (kuniga 5 GPU-daq; PRO 40 GPU-daq)",
      supportsCloning: true,
      supportsEmotions: true,
    },
    {
      id: "edge_tts",
      name: "Edge-TTS (Madina & Sardor)",
      configured: config.enableEdgeTts,
      descriptionUz: "Tiniq qiz bola (Madina/Malika/Nigora) va o\u2018g\u2018il bola (Sardor/Bobur) ovozlari — darhol kalitsiz ishlaydi.",
      costLabelUz: "Bepul (norasmiy endpoint)",
      supportsCloning: false,
      supportsEmotions: false,
    },
    {
      id: "elevenlabs",
      name: "ElevenLabs Official API",
      configured: Boolean(config.elevenLabsApiKey?.trim()),
      descriptionUz: "Ixtiyoriy: rasmiy eleven_v4 / v3 / flash_v2_5 (uz) + hissiyot teglar.",
      costLabelUz: "Belgi bo\u2018yicha pullik (BYOK)",
      supportsCloning: true,
      supportsEmotions: true,
    },
  ];
}

export function resolveProvider(
  requested: ProviderId | undefined,
  voice: VoiceInfo,
  config: ProviderConfig
): ResolvedProviderId {
  const pref = requested && requested !== "auto" ? requested : config.defaultProvider;

  if (pref === "elevenlabs") {
    if (config.elevenLabsApiKey?.trim()) return "elevenlabs";
    if (config.hfSpaceUrl?.trim()) return "hf_space";
    return "edge_tts";
  }

  if (pref === "hf_space") {
    if (config.hfSpaceUrl?.trim()) return "hf_space";
    if (config.enableEdgeTts) return "edge_tts";
    throw new Error("HF_SPACE_URL sozlanmagan va Edge-TTS o\u2018chirilgan.");
  }

  if (pref === "edge_tts") {
    if (config.enableEdgeTts) return "edge_tts";
    if (config.hfSpaceUrl?.trim()) return "hf_space";
    throw new Error("Edge-TTS o\u2018chirilgan va HF_SPACE_URL sozlanmagan.");
  }

  // auto: foydalanuvchi tanlagan ovozning o'z provayderi sozlangan bo'lsa undan boshlaymiz
  if (voice.provider === "elevenlabs" && config.elevenLabsApiKey?.trim()) return "elevenlabs";
  if (voice.provider === "hf_space" && config.hfSpaceUrl?.trim()) return "hf_space";
  if (voice.provider === "edge_tts" && config.enableEdgeTts) return "edge_tts";

  // Aks holda eng yaxshi mavjud provayder
  if (config.hfSpaceUrl?.trim()) return "hf_space";
  if (config.enableEdgeTts) return "edge_tts";
  if (config.elevenLabsApiKey?.trim()) return "elevenlabs";
  throw new Error("Hech qaysi TTS dvigateli faol emas.");
}

export async function synthesizeSpeech(
  req: SynthesizeRequest,
  config: ProviderConfig,
  availableVoices: VoiceInfo[] = BUILTIN_VOICES
): Promise<SynthesizeResult> {
  const rawText = req.text.trim();
  if (!rawText) {
    throw new Error("Matn bo\u2018sh bo\u2018lishi mumkin emas.");
  }

  const voice =
    availableVoices.find((v) => v.id === req.voiceId || v.providerVoiceId === req.voiceId) ??
    availableVoices[0] ??
    BUILTIN_VOICES[0];

  const format: AudioFormat = req.format ?? "mp3";
  const speed = Math.max(0.7, Math.min(1.3, req.speed ?? 1.0));
  const targetProvider = resolveProvider(req.provider, voice, config);

  if (targetProvider === "elevenlabs") {
    validateElevenLabsModelForUzbek(req.model);
  }

  const apostropheProfile = targetProvider === "hf_space" ? "unicode" : "ascii";
  const plan = buildSpeechPlan(rawText, {
    apostropheProfile,
    scriptMode: req.scriptMode ?? "auto",
    expandNumbers: req.normalizeText !== false,
    expandAbbreviations: req.normalizeText !== false,
    customRules: req.customRules ?? [],
    defaultEmotion: req.emotion ?? "neutral",
    pauseScale: req.pauseScale ?? 1.0,
    maxChars:
      targetProvider === "elevenlabs"
        ? 1800
        : targetProvider === "edge_tts"
          ? 1400
          : 420,
  });

  if (plan.chunks.length === 0) {
    throw new Error("Normalizatsiyadan keyin o\u2018qiladigan matn qolmadi.");
  }

  const cacheKey = computeCacheKey({
    text: plan.normalizedText,
    voiceId: voice.id,
    provider: targetProvider,
    model: req.model,
    emotion: req.emotion,
    speed,
    stability: req.stability,
    similarityBoost: req.similarityBoost,
    format,
    scriptMode: req.scriptMode,
    normalizeText: req.normalizeText,
  });

  let providerUsed: ResolvedProviderId = targetProvider;
  let fallbackUsed = false;
  let fallbackReason: string | undefined;
  let modelUsed =
    targetProvider === "hf_space"
      ? "navoiy-tts (GPU)"
      : targetProvider === "elevenlabs"
        ? validateElevenLabsModelForUzbek(req.model)
        : "edge-tts-neural";

  let effectiveVoice = voice;
  const segments: AudioSegmentBuffer[] = [];

  if (targetProvider === "hf_space") {
    effectiveVoice = voice.provider === "hf_space" ? voice : findFallbackHfVoice(voice.gender);
    const batched = batchChunksForGpu(plan.chunks, 450);
    try {
      for (const chunk of batched) {
        const res = await synthesizeWithHfSpace({
          text: chunk.text,
          voice: effectiveVoice,
          emotion: chunk.emotion,
          speed,
          config,
          referenceAudioUrl: req.referenceAudioUrl,
        });
        segments.push({
          buffer: res.buffer,
          ext: res.ext,
          pauseAfterMs: chunk.pauseAfterMs,
        });
      }
    } catch (err) {
      if (!config.enableEdgeTts) throw err;
      // Avtomatik Edge-TTS fallback (jins saqlanadi: qiz bola -> Madina, o'g'il bola -> Sardor!)
      segments.length = 0;
      fallbackUsed = true;
      fallbackReason = err instanceof Error ? err.message : String(err);
      providerUsed = "edge_tts";
      modelUsed = "edge-tts-neural (fallback)";
      const edgeVoice = findFallbackEdgeVoice(voice.gender);
      effectiveVoice = edgeVoice;
      for (const chunk of plan.chunks) {
        const mp3 = await synthesizeWithEdgeTts({
          text: chunk.text,
          voice: edgeVoice,
          speed,
          pythonBin: config.edgeTtsPython,
        });
        segments.push({ buffer: mp3, ext: "mp3", pauseAfterMs: chunk.pauseAfterMs });
      }
    }
  } else if (targetProvider === "elevenlabs") {
    const elModel = validateElevenLabsModelForUzbek(req.model);
    modelUsed = elModel;
    for (const chunk of plan.chunks) {
      const taggedText =
        chunk.elevenLabsTag && (elModel === "eleven_v4" || elModel === "eleven_v3" || elModel === "eleven_v4_turbo")
          ? `${chunk.elevenLabsTag} ${chunk.text}`
          : chunk.text;
      const mp3 = await synthesizeWithElevenLabs({
        text: taggedText,
        voiceId: voice.provider === "elevenlabs" ? voice.providerVoiceId : "21m00Tcm4TlvDq8ikWAM",
        model: elModel,
        stability: req.stability,
        similarityBoost: req.similarityBoost,
        speed,
        config,
      });
      segments.push({ buffer: mp3, ext: "mp3", pauseAfterMs: chunk.pauseAfterMs });
    }
  } else {
    const edgeVoice = voice.provider === "edge_tts" ? voice : findFallbackEdgeVoice(voice.gender);
    for (const chunk of plan.chunks) {
      const mp3 = await synthesizeWithEdgeTts({
        text: chunk.text,
        voice: edgeVoice,
        speed,
        pythonBin: config.edgeTtsPython,
      });
      segments.push({ buffer: mp3, ext: "mp3", pauseAfterMs: chunk.pauseAfterMs });
    }
  }

  const mastered = await stitchAndMasterAudio(segments, format, config.ffmpegPath || "ffmpeg");
  return {
    audioBuffer: mastered.buffer,
    format,
    mimeType: FORMAT_META[format].mimeType,
    durationMs: mastered.durationMs,
    normalizedText: plan.normalizedText,
    chunkCount: plan.chunks.length,
    charCount: plan.totalChars,
    providerUsed,
    modelUsed,
    voiceId: effectiveVoice.id,
    voiceName: effectiveVoice.name,
    fallbackUsed,
    fallbackReason,
    cacheKey,
    fromCache: false,
  };
}

export async function synthesizeDialogue(
  req: SynthesizeDialogueRequest,
  config: ProviderConfig,
  availableVoices: VoiceInfo[] = BUILTIN_VOICES
): Promise<SynthesizeResult> {
  const validLines = req.lines.filter((l) => l.text.trim().length > 0);
  if (validLines.length === 0) {
    throw new Error("Dialogda kamida bitta matnli qator bo\u2018lishi kerak.");
  }

  const format: AudioFormat = req.format ?? "mp3";
  const segments: AudioSegmentBuffer[] = [];
  const normalizedLines: string[] = [];
  let totalChars = 0;
  let totalChunks = 0;
  let fallbackUsed = false;
  let lastProvider: ResolvedProviderId = "edge_tts";
  let lastModel = "edge-tts-neural";

  for (let i = 0; i < validLines.length; i++) {
    const line = validLines[i];
    const part = await synthesizeSpeech(
      {
        text: line.text,
        voiceId: line.voiceId,
        provider: req.provider,
        model: req.model,
        emotion: line.emotion,
        speed: req.speed,
        format: "wav",
        normalizeText: req.normalizeText,
        scriptMode: req.scriptMode,
        customRules: req.customRules,
      },
      config,
      availableVoices
    );

    totalChars += part.charCount;
    totalChunks += part.chunkCount;
    lastProvider = part.providerUsed;
    lastModel = part.modelUsed;
    fallbackUsed = fallbackUsed || part.fallbackUsed;
    normalizedLines.push(`${line.speaker || part.voiceName}: ${part.normalizedText}`);

    segments.push({
      buffer: part.audioBuffer,
      ext: "wav",
      pauseAfterMs:
        i === validLines.length - 1 ? 0 : Math.max(100, Math.min(3000, line.pauseAfterMs ?? 450)),
    });
  }

  const mastered = await stitchAndMasterAudio(segments, format, config.ffmpegPath || "ffmpeg");
  const normalizedText = normalizedLines.join("\n");
  return {
    audioBuffer: mastered.buffer,
    format,
    mimeType: FORMAT_META[format].mimeType,
    durationMs: mastered.durationMs,
    normalizedText,
    chunkCount: totalChunks,
    charCount: totalChars,
    providerUsed: lastProvider,
    modelUsed: lastModel,
    voiceId: "dialogue",
    voiceName: `Dialog (${validLines.length} qator)`,
    fallbackUsed,
    cacheKey: computeCacheKey({
      text: normalizedText,
      voiceId: "dialogue",
      provider: lastProvider,
      model: lastModel,
      format,
    }),
    fromCache: false,
  };
}
