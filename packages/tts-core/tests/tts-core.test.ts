import { describe, expect, it } from "vitest";
import {
  BUILTIN_VOICES,
  GAPIRING_VOICES,
  NAVOIY_VOICES,
  computeCacheKey,
  findFallbackHfVoice,
  resolveDialogueLinePlan,
  resolveProvider,
  resolveVoiceById,
  validateElevenLabsModelForUzbek,
} from "../src/index.js";

describe("tts-core", () => {
  it("keeps two separate Uzbek catalogs: gapiring_uz and navoiy_uz", () => {
    expect(GAPIRING_VOICES.length).toBeGreaterThanOrEqual(10);
    expect(GAPIRING_VOICES.every((v) => v.provider === "gapiring" && v.catalog === "gapiring_uz")).toBe(true);
    expect(GAPIRING_VOICES.some((v) => v.id === "gp-m1-news" && v.gapiringSerious)).toBe(true);

    expect(NAVOIY_VOICES.every((v) => v.provider === "hf_space" && v.catalog === "navoiy_uz")).toBe(true);
    expect(BUILTIN_VOICES.every((v) => v.provider !== ("kittentts" as string))).toBe(true);
    expect(BUILTIN_VOICES[0].id).toBe("gp-m1-news");
    expect(findFallbackHfVoice("female").id).toBe("hf-nilufar");
    expect(findFallbackHfVoice("male").id).toBe("hf-davron");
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
    };
    expect(resolveProvider("auto", GAPIRING_VOICES[0], cfg)).toBe("gapiring");
    expect(resolveProvider("auto", NAVOIY_VOICES[0], cfg)).toBe("hf_space");
    expect(() => resolveProvider("hf_space", NAVOIY_VOICES[0], { defaultProvider: "gapiring" })).toThrow(/HF_SPACE_URL/);
  });

  it("resolves plain voice names, prefixed names, and catalog aliases accurately", () => {
    expect(resolveVoiceById(BUILTIN_VOICES, "Umid").id).toBe("hf-umid");
    expect(resolveVoiceById(BUILTIN_VOICES, "umid (ai)").id).toBe("hf-umid");
    expect(resolveVoiceById(BUILTIN_VOICES, "Nilufar").id).toBe("hf-nilufar");
    expect(resolveVoiceById(BUILTIN_VOICES, "Sevara").id).toBe("hf-sevara");
    expect(resolveVoiceById(BUILTIN_VOICES, "Davron").id).toBe("hf-davron");
    expect(resolveVoiceById(BUILTIN_VOICES, "Akmal").id).toBe("gp-m1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "Laylo").id).toBe("gp-f1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "Shahnoza").id).toBe("gp-f1-warm");
    expect(resolveVoiceById(BUILTIN_VOICES, "Temur (Audiokitob)").id).toBe("gp-m1-book");

    expect(resolveVoiceById(BUILTIN_VOICES, "gapiring").id).toBe("gp-m1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "gapiring-female").id).toBe("gp-f1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "Gapiring (qiz)").id).toBe("gp-f1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "gapiring ayol").id).toBe("gp-f1-news");
    expect(resolveVoiceById(BUILTIN_VOICES, "navoiy").id).toBe("hf-nilufar");
    expect(resolveVoiceById(BUILTIN_VOICES, "navoiy-male").id).toBe("hf-davron");
    expect(resolveVoiceById(BUILTIN_VOICES, "navoiy umid").id).toBe("hf-umid");
    expect(resolveVoiceById(BUILTIN_VOICES, "gapiring laylo").id).toBe("gp-f1-news");
  });

  it("routes mixed dialogue lines to each voice's own engine", () => {
    const cfg = {
      defaultProvider: "gapiring" as const,
      gapiringEnabled: true,
      hfSpaceUrl: "https://example.gradio.live",
    };

    const maleNavoiy = resolveDialogueLinePlan({ speaker: "Bola", voiceId: "Umid" }, cfg, BUILTIN_VOICES);
    const femaleGapiring = resolveDialogueLinePlan(
      { speaker: "Qiz", voiceId: "gapiring-female" },
      cfg,
      BUILTIN_VOICES
    );
    const femaleNavoiy = resolveDialogueLinePlan({ speaker: "Qiz", voiceId: "Nilufar" }, cfg, BUILTIN_VOICES);
    const maleGapiring = resolveDialogueLinePlan({ speaker: "Bola", voiceId: "Akmal" }, cfg, BUILTIN_VOICES);

    expect(maleNavoiy.voice.id).toBe("hf-umid");
    expect(maleNavoiy.provider).toBe("hf_space");
    expect(femaleGapiring.voice.id).toBe("gp-f1-news");
    expect(femaleGapiring.provider).toBe("gapiring");
    expect(femaleNavoiy.voice.id).toBe("hf-nilufar");
    expect(femaleNavoiy.provider).toBe("hf_space");
    expect(maleGapiring.voice.id).toBe("gp-m1-news");
    expect(maleGapiring.provider).toBe("gapiring");

    // Agar HF_SPACE_URL o'chirilgan bo'lsa, Navoiy qatori xato qaytaradi (Gapiring'ga yashirin o'tmaydi)
    expect(() =>
      resolveDialogueLinePlan({ voiceId: "Umid" }, { defaultProvider: "gapiring", gapiringEnabled: true }, BUILTIN_VOICES)
    ).toThrow(/HF_SPACE_URL/);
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
