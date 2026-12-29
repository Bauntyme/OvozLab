import { describe, expect, it } from "vitest";
import {
  BUILTIN_VOICES,
  GAPIRING_VOICES,
  KITTENTTS_ALLOWED_LANGS,
  KITTENTTS_VOICES,
  NAVOIY_VOICES,
  computeCacheKey,
  findFallbackHfVoice,
  resolveProvider,
  resolveVoiceById,
  validateElevenLabsModelForUzbek,
} from "../src/index.js";

describe("tts-core", () => {
  it("keeps three separate catalogs: gapiring_uz, navoiy_uz, kittentts", () => {
    expect(GAPIRING_VOICES.length).toBeGreaterThanOrEqual(10);
    expect(GAPIRING_VOICES.every((v) => v.provider === "gapiring" && v.catalog === "gapiring_uz")).toBe(true);
    expect(GAPIRING_VOICES.some((v) => v.id === "gp-m1-news" && v.gapiringSerious)).toBe(true);

    expect(NAVOIY_VOICES.every((v) => v.provider === "hf_space" && v.catalog === "navoiy_uz")).toBe(true);
    expect(BUILTIN_VOICES[0].id).toBe("gp-m1-news");
    expect(findFallbackHfVoice("female").id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("male").id).toBe("hf-davron");

    const excluded = ["hi", "in", "id", "pt", "pl", "ko", "ja", "zh", "de", "es"];
    expect(KITTENTTS_VOICES.length).toBeGreaterThanOrEqual(35);
    for (const v of KITTENTTS_VOICES) {
      expect(v.provider).toBe("kittentts");
      expect(v.catalog).toBe("kittentts");
      for (const lang of v.languages) {
        expect(KITTENTTS_ALLOWED_LANGS).toContain(lang);
        expect(excluded).not.toContain(lang);
      }
    }
  });

  it("isolates each catalog to its own provider with no accidental fallback", () => {
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-malika").id).toBe("hf-sevara");
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-sardor").id).toBe("hf-davron");
    expect(resolveVoiceById(BUILTIN_VOICES, "uz-madina").id).toBe("hf-nilufar");
    expect(resolveVoiceById(BUILTIN_VOICES, "Sardor").id).toBe("hf-davron");

    const cfg = {
      defaultProvider: "gapiring" as const,
      gapiringEnabled: true,
      hfSpaceUrl: "https://example.gradio.live",
      kittenTtsUrl: "https://kitten.gradio.live",
    };
    expect(resolveProvider("auto", GAPIRING_VOICES[0], cfg)).toBe("gapiring");
    expect(resolveProvider("auto", NAVOIY_VOICES[0], cfg)).toBe("hf_space");
    expect(resolveProvider("auto", KITTENTTS_VOICES[0], cfg)).toBe("kittentts");
    expect(() => resolveProvider("kittentts", KITTENTTS_VOICES[0], { defaultProvider: "gapiring" })).toThrow(/KITTENTTS_URL/);
    expect(() => resolveProvider("hf_space", NAVOIY_VOICES[0], { defaultProvider: "gapiring" })).toThrow(/HF_SPACE_URL/);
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
