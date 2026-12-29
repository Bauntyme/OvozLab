import { describe, expect, it } from "vitest";
import {
  BUILTIN_VOICES,
  computeCacheKey,
  findFallbackEdgeVoice,
  findFallbackHfVoice,
  isEdgeTtsAvailable,
  isFfmpegAvailable,
  resolveProvider,
  synthesizeSpeech,
  validateElevenLabsModelForUzbek,
} from "../src/index.js";

describe("tts-core", () => {
  it("includes both female (qiz bola) and male Uzbek voices", () => {
    const females = BUILTIN_VOICES.filter((v) => v.gender === "female");
    const males = BUILTIN_VOICES.filter((v) => v.gender === "male");
    expect(females.length).toBeGreaterThanOrEqual(3);
    expect(males.length).toBeGreaterThanOrEqual(2);
    expect(findFallbackEdgeVoice("female").providerVoiceId).toBe("uz-UZ-MadinaNeural");
    expect(findFallbackEdgeVoice("male").providerVoiceId).toBe("uz-UZ-SardorNeural");
    expect(BUILTIN_VOICES[0].id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("female").id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("male").id).toBe("hf-davron");
  });

  it("forces hf_space and never routes to edge_tts when disabled", () => {
    const edgeVoice = BUILTIN_VOICES.find((v) => v.id === "uz-madina")!;
    const cfg = {
      defaultProvider: "hf_space" as const,
      enableEdgeTts: false,
      edgeTtsPython: "python3",
      hfSpaceUrl: "https://example.gradio.live",
    };
    expect(resolveProvider("auto", edgeVoice, cfg)).toBe("hf_space");
    expect(resolveProvider("edge_tts", edgeVoice, cfg)).toBe("hf_space");
  });

  it("blocks eleven_multilingual_v2 for Uzbek and accepts v4/v3/flash_v2_5", () => {
    expect(() => validateElevenLabsModelForUzbek("eleven_multilingual_v2")).toThrow(/o.zbek/i);
    expect(validateElevenLabsModelForUzbek("eleven_v4")).toBe("eleven_v4");
    expect(validateElevenLabsModelForUzbek("eleven_v3")).toBe("eleven_v3");
    expect(validateElevenLabsModelForUzbek("eleven_flash_v2_5")).toBe("eleven_flash_v2_5");
  });

  it("computes deterministic cache keys", () => {
    const a = computeCacheKey({ text: "Salom", voiceId: "uz-madina", provider: "edge_tts", format: "mp3" });
    const b = computeCacheKey({ text: "Salom", voiceId: "uz-madina", provider: "edge_tts", format: "mp3" });
    const c = computeCacheKey({ text: "Salom!", voiceId: "uz-madina", provider: "edge_tts", format: "mp3" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("synthesizes real Uzbek female speech via edge-tts + ffmpeg when installed", async () => {
    const [hasEdge, hasFfmpeg] = await Promise.all([isEdgeTtsAvailable(), isFfmpegAvailable()]);
    if (!hasEdge || !hasFfmpeg) {
      return;
    }

    const result = await synthesizeSpeech(
      {
        text: "Assalomu alaykum! 2026-yil 29-dekabr, O\u2018zbekistonda OvozLab sinovi muvaffaqiyatli ishlamoqda.",
        voiceId: "uz-madina",
        provider: "edge_tts",
        format: "mp3",
      },
      {
        defaultProvider: "edge_tts",
        enableEdgeTts: true,
        edgeTtsPython: "python3",
      }
    );

    expect(result.audioBuffer.length).toBeGreaterThan(5000);
    expect(result.durationMs).toBeGreaterThan(1500);
    expect(result.providerUsed).toBe("edge_tts");
    expect(result.voiceId).toBe("uz-madina");
  }, 60_000);
});
