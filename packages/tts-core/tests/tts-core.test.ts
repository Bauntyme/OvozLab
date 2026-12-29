import { describe, expect, it } from "vitest";
import {
  BUILTIN_VOICES,
  computeCacheKey,
  findFallbackHfVoice,
  resolveProvider,
  resolveVoiceById,
  validateElevenLabsModelForUzbek,
} from "../src/index.js";

describe("tts-core", () => {
  it("exposes only Navoiy TTS GPU voices (no edge-tts) for female and male", () => {
    const females = BUILTIN_VOICES.filter((v) => v.gender === "female");
    const males = BUILTIN_VOICES.filter((v) => v.gender === "male");
    expect(females.length).toBeGreaterThanOrEqual(2);
    expect(males.length).toBeGreaterThanOrEqual(2);
    expect(BUILTIN_VOICES.every((v) => v.provider === "hf_space")).toBe(true);
    expect(BUILTIN_VOICES[0].id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("female").id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("male").id).toBe("hf-davron");
  });

  it("remaps legacy cached edge-tts voice IDs and provider requests to hf_space", () => {
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-malika").id).toBe("hf-sevara");
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-sardor").id).toBe("hf-davron");
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-madina").id).toBe("hf-nilufar");
    expect(resolveVoiceById(BUILTIN_VOICES, "Sardor").id).toBe("hf-davron");

    const cfg = {
      defaultProvider: "hf_space" as const,
      hfSpaceUrl: "https://example.gradio.live",
    };
    expect(resolveProvider("auto", BUILTIN_VOICES[0], cfg)).toBe("hf_space");
    expect(resolveProvider("edge_tts", BUILTIN_VOICES[0], cfg)).toBe("hf_space");
    expect(() => resolveProvider("hf_space", BUILTIN_VOICES[0], { defaultProvider: "hf_space" })).toThrow(/HF_SPACE_URL/);
  });

  it("blocks eleven_multilingual_v2 for Uzbek and accepts v4/v3/flash_v2_5", () => {
    expect(() => validateElevenLabsModelForUzbek("eleven_multilingual_v2")).toThrow(/o.zbek/i);
    expect(validateElevenLabsModelForUzbek("eleven_v4")).toBe("eleven_v4");
    expect(validateElevenLabsModelForUzbek("eleven_v3")).toBe("eleven_v3");
    expect(validateElevenLabsModelForUzbek("eleven_flash_v2_5")).toBe("eleven_flash_v2_5");
  });

  it("computes deterministic cache keys", () => {
    const a = computeCacheKey({ text: "Salom", voiceId: "hf-nilufar", provider: "hf_space", format: "mp3" });
    const b = computeCacheKey({ text: "Salom", voiceId: "hf-nilufar", provider: "hf_space", format: "mp3" });
    const c = computeCacheKey({ text: "Salom!", voiceId: "hf-nilufar", provider: "hf_space", format: "mp3" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
