import { DRAMA_EMOTIONS, buildSpeechPlan, type SpeechChunk } from "@ovozlab/uzbek-nlp";
import { stitchAndMasterAudio, type AudioSegmentBuffer } from "./audio-pipeline.js";
import { computeCacheKey } from "./cache.js";
import { synthesizeWithElevenLabs, validateElevenLabsModelForUzbek } from "./providers/elevenlabs.js";
import { prepareTextForGapiring, synthesizeWithGapiring } from "./providers/gapiring.js";
import { synthesizeWithHfSpace } from "./providers/hf-space.js";
import {
  FORMAT_META,
  type AudioFormat,
  type DialogueLineDetail,
  type DialogueLineInput,
  type ProviderConfig,
  type ProviderId,
  type ProviderStatus,
  type ResolvedProviderId,
  type SynthesizeDialogueRequest,
  type SynthesizeRequest,
  type SynthesizeResult,
  type VoiceInfo,
} from "./types.js";
import { BUILTIN_VOICES, findFallbackHfVoice, resolveVoiceById } from "./voices.js";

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

function applyRulesOnly(text: string, rules: SynthesizeRequest["customRules"]): string {
  let out = text;
  for (const r of rules ?? []) {
    if (!r.pattern) continue;
    try {
      const rx = r.isRegex
        ? new RegExp(r.pattern, r.caseSensitive ? "g" : "gi")
        : new RegExp(r.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), r.caseSensitive ? "g" : "gi");
      out = out.replace(rx, r.replacement);
    } catch {
      // ignore bad regex
    }
  }
  return out;
}

export function getProviderStatuses(config: ProviderConfig): ProviderStatus[] {
  return [
    {
      id: "gapiring",
      name: "Gapiring v2 (O‘zbekcha 24/7)",
      configured: config.gapiringEnabled !== false,
      descriptionUz: "Colab’siz 24/7 CPU: jiddiy, aniq o‘zbekcha diktor va audiokitob (m1/f1), inglizcha so‘zlarni tabiiy o‘qiydi.",
      costLabelUz: "Bepul 24/7 CPU",
      supportsCloning: false,
      supportsEmotions: true,
    },
    {
      id: "hf_space",
      name: "Navoiy TTS (O‘zbekcha GPU)",
      configured: Boolean(config.hfSpaceUrl?.trim()),
      descriptionUz: "Alohida GPU katalog — Nilufar, Sevara, Davron, Umid hamda rozilik bilan ovoz klonlash.",
      costLabelUz: "Bepul GPU",
      supportsCloning: true,
      supportsEmotions: true,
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
  requested: ProviderId | string | undefined,
  voice: VoiceInfo,
  config: ProviderConfig
): ResolvedProviderId {
  const raw = requested === "edge_tts" ? "hf_space" : requested;

  // Har bir katalog qat'iy o'z provayderiga bog'lanadi (aralashib ketmaydi!)
  if (raw === "gapiring" || voice.provider === "gapiring") {
    if (config.gapiringEnabled !== false) return "gapiring";
    throw new Error("Gapiring v2 o\u2018chirilgan.");
  }

  if (raw === "elevenlabs" || voice.provider === "elevenlabs") {
    if (config.elevenLabsApiKey?.trim()) return "elevenlabs";
    if (raw === "elevenlabs") throw new Error("ELEVENLABS_API_KEY sozlanmagan.");
  }

  if (raw === "hf_space" || voice.provider === "hf_space") {
    if (config.hfSpaceUrl?.trim()) return "hf_space";
    throw new Error("HF_SPACE_URL sozlanmagan. Navoiy TTS GPU serverini ulang yoki Gapiring v2 katalogidan foydalaning.");
  }

  if (config.defaultProvider === "gapiring" && config.gapiringEnabled !== false) return "gapiring";
  if (config.hfSpaceUrl?.trim()) return "hf_space";
  if (config.gapiringEnabled !== false) return "gapiring";
  if (config.elevenLabsApiKey?.trim()) return "elevenlabs";
  throw new Error("Hech qaysi TTS provayder sozlanmagan.");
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

  const voice = resolveVoiceById(availableVoices, req.voiceId);
  const format: AudioFormat = req.format ?? "mp3";
  const speed = Math.max(0.7, Math.min(1.3, req.speed ?? 1.0));
  const targetProvider = resolveProvider(req.provider, voice, config);

  if (targetProvider === "elevenlabs") {
    validateElevenLabsModelForUzbek(req.model);
  }

  // === Gapiring v2 (24/7 CPU, o'zining literary normalizatori bilan — inglizcha so'zlar saqlanadi!) ===
  if (targetProvider === "gapiring") {
    const gpVoice =
      voice.provider === "gapiring"
        ? voice
        : availableVoices.find((v) => v.provider === "gapiring" && v.gender === voice.gender) ??
          availableVoices.find((v) => v.provider === "gapiring") ??
          voice;
    const preparedText = prepareTextForGapiring(
      applyRulesOnly(rawText, req.customRules),
      req.emotion,
      req.normalizeText !== false
    );
    const cacheKey = computeCacheKey({
      text: preparedText,
      voiceId: gpVoice.id,
      provider: "gapiring",
      emotion: req.emotion,
      speed,
      naturalPauses: req.naturalPauses,
      normalizeStyle: req.normalizeStyle,
      format,
      normalizeText: req.normalizeText,
    });

    const res = await synthesizeWithGapiring({
      text: preparedText,
      voice: gpVoice,
      emotion: req.emotion,
      speed,
      naturalPauses: req.naturalPauses,
      normalizeStyle: req.normalizeStyle,
      config,
      normalize: req.normalizeText !== false,
    });
    const masterProfile = req.emotion && DRAMA_EMOTIONS.has(req.emotion) ? "drama" : "standard";
    const mastered = await stitchAndMasterAudio(
      [{ buffer: res.buffer, ext: res.ext, pauseAfterMs: 0 }],
      format,
      config.ffmpegPath || "ffmpeg",
      masterProfile
    );
    return {
      audioBuffer: mastered.buffer,
      format,
      mimeType: FORMAT_META[format].mimeType,
      durationMs: mastered.durationMs,
      normalizedText: preparedText,
      chunkCount: 1,
      charCount: preparedText.length,
      providerUsed: "gapiring",
      modelUsed: `gapiring-v2-${config.gapiringModel || "edge"}`,
      voiceId: gpVoice.id,
      voiceName: gpVoice.name,
      fallbackUsed: false,
      cacheKey,
      fromCache: false,
    };
  }

  // === Navoiy TTS GPU / ElevenLabs ===
  const apostropheProfile = targetProvider === "hf_space" ? "unicode" : "ascii";
  const plan = buildSpeechPlan(rawText, {
    apostropheProfile,
    scriptMode: req.scriptMode ?? "auto",
    expandNumbers: req.normalizeText !== false,
    expandAbbreviations: req.normalizeText !== false,
    customRules: req.customRules ?? [],
    defaultEmotion: req.emotion ?? "neutral",
    pauseScale: req.pauseScale ?? 1.0,
    maxChars: targetProvider === "elevenlabs" ? 1800 : 420,
  });

  if (plan.chunks.length === 0) {
    throw new Error("Normalizatsiyadan keyin o\u2018qiladigan matn qolmadi.");
  }

  const effectiveVoice =
    targetProvider === "hf_space" && voice.provider !== "hf_space"
      ? findFallbackHfVoice(voice.gender)
      : voice;

  const cacheKey = computeCacheKey({
    text: plan.normalizedText,
    voiceId: effectiveVoice.id,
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

  const providerUsed: ResolvedProviderId = targetProvider;
  const modelUsed =
    targetProvider === "hf_space"
      ? "navoiy-tts (GPU)"
      : validateElevenLabsModelForUzbek(req.model);

  const segments: AudioSegmentBuffer[] = [];

  if (targetProvider === "hf_space") {
    const batched = batchChunksForGpu(plan.chunks, 450);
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
  } else {
    const elModel = validateElevenLabsModelForUzbek(req.model);
    for (const chunk of plan.chunks) {
      const taggedText =
        chunk.elevenLabsTag && (elModel === "eleven_v4" || elModel === "eleven_v3" || elModel === "eleven_v4_turbo")
          ? `${chunk.elevenLabsTag} ${chunk.text}`
          : chunk.text;
      const mp3 = await synthesizeWithElevenLabs({
        text: taggedText,
        voiceId: effectiveVoice.provider === "elevenlabs" ? effectiveVoice.providerVoiceId : "21m00Tcm4TlvDq8ikWAM",
        model: elModel,
        stability: req.stability,
        similarityBoost: req.similarityBoost,
        speed,
        config,
      });
      segments.push({ buffer: mp3, ext: "mp3", pauseAfterMs: chunk.pauseAfterMs });
    }
  }

  const mastered = await stitchAndMasterAudio(
    segments,
    format,
    config.ffmpegPath || "ffmpeg",
    req.emotion && DRAMA_EMOTIONS.has(req.emotion) ? "drama" : "standard"
  );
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
    fallbackUsed: false,
    cacheKey,
    fromCache: false,
  };
}

export function resolveDialogueLinePlan(
  line: Pick<DialogueLineInput, "speaker" | "voiceId" | "provider">,
  config: ProviderConfig,
  availableVoices: VoiceInfo[] = BUILTIN_VOICES
): { voice: VoiceInfo; provider: ResolvedProviderId } {
  const voice = resolveVoiceById(availableVoices, line.voiceId);
  // Har bir dialog qatori qat'iy o'z ovoz katalogidagi dvigatelda yaratiladi
  // (global provider aralash dialogdagi boshqa katalog ovozini o'g'irlab ketmaydi!)
  const requestedLineProvider = line.provider && line.provider !== "auto" ? line.provider : "auto";
  const provider = resolveProvider(requestedLineProvider, voice, config);
  return { voice, provider };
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
  const providersUsed: ResolvedProviderId[] = [];
  const lineDetails: DialogueLineDetail[] = [];
  let totalChars = 0;
  let totalChunks = 0;
  let lastProvider: ResolvedProviderId = "gapiring";
  let lastModel = "gapiring-v2-edge";

  for (let i = 0; i < validLines.length; i++) {
    const line = validLines[i];
    const linePlan = resolveDialogueLinePlan(line, config, availableVoices);
    const part = await synthesizeSpeech(
      {
        text: line.text,
        voiceId: linePlan.voice.id,
        provider: linePlan.provider,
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
    if (!providersUsed.includes(part.providerUsed)) {
      providersUsed.push(part.providerUsed);
    }
    lineDetails.push({
      speaker: line.speaker,
      voiceId: part.voiceId,
      voiceName: part.voiceName,
      catalog: linePlan.voice.catalog,
      providerUsed: part.providerUsed,
      modelUsed: part.modelUsed,
    });
    normalizedLines.push(`${line.speaker || part.voiceName}: ${part.normalizedText}`);

    segments.push({
      buffer: part.audioBuffer,
      ext: "wav",
      pauseAfterMs:
        i === validLines.length - 1 ? 0 : Math.max(100, Math.min(3000, line.pauseAfterMs ?? 450)),
    });
  }

  const hasDrama = validLines.some((l) => l.emotion && DRAMA_EMOTIONS.has(l.emotion));
  const mastered = await stitchAndMasterAudio(
    segments,
    format,
    config.ffmpegPath || "ffmpeg",
    hasDrama ? "drama" : "standard"
  );
  const normalizedText = normalizedLines.join("\n");
  const combinedModelUsed =
    providersUsed.length > 1 ? `mixed (${providersUsed.join(" + ")})` : lastModel;
  return {
    audioBuffer: mastered.buffer,
    format,
    mimeType: FORMAT_META[format].mimeType,
    durationMs: mastered.durationMs,
    normalizedText,
    chunkCount: totalChunks,
    charCount: totalChars,
    providerUsed: lastProvider,
    providersUsed,
    lineDetails,
    modelUsed: combinedModelUsed,
    voiceId: "dialogue",
    voiceName: `Dialog (${validLines.length} qator)`,
    fallbackUsed: false,
    cacheKey: computeCacheKey({
      text: normalizedText,
      voiceId: "dialogue",
      provider: providersUsed.join("+"),
      model: combinedModelUsed,
      format,
    }),
    fromCache: false,
  };
}
