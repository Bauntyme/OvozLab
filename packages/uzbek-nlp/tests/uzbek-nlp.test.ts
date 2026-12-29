import { describe, expect, it } from "vitest";
import {
  buildSpeechPlan,
  cyrillicToLatin,
  detectScript,
  latinToCyrillic,
  normalizeApostrophes,
  normalizeUzbekText,
  parseAudioTags,
} from "../src/index.js";

describe("uzbek-nlp", () => {
  it("normalizes Uzbek apostrophes across unicode and ascii profiles", () => {
    expect(normalizeApostrophes("O'zbekiston G'alaba ya'ni", "unicode")).toBe(
      "O\u2018zbekiston G\u2018alaba ya\u2019ni"
    );
    expect(normalizeApostrophes("O\u2018zbekiston G\u2018alaba", "ascii")).toBe(
      "O'zbekiston G'alaba"
    );
  });

  it("transliterates Cyrillic to Latin and back accurately", () => {
    const cyr = "Ўзбекистон Республикаси, Тошкент шаҳри. Ёшлар ва ғоялар!";
    const lat = cyrillicToLatin(cyr, "unicode");
    expect(lat).toContain("O\u2018zbekiston");
    expect(lat).toContain("shahri");
    expect(lat).toContain("Yoshlar");
    expect(lat).toContain("g\u2018oyalar");
    expect(detectScript(cyr)).toBe("cyrillic");
    expect(latinToCyrillic("O\u2018zbekiston")).toBe("Ўзбекистон");
  });

  it("expands complex Uzbek dates, times, currency, percentages and abbreviations", () => {
    const raw =
      "2026-yil 29-dekabr soat 15:30 da $1,250.50 qiymatdagi AI loyihamiz O'zR bo'ylab 50% tezroq ishlaydi!";
    const out = normalizeUzbekText(raw, { apostropheProfile: "unicode" });
    expect(out).toContain("ikki ming yigirma oltinchi yil");
    expect(out).toContain("yigirma to\u2018qqizinchi dekabr");
    expect(out).toContain("soat o\u2018n besh o\u2018ttizda");
    expect(out).not.toContain("soat soat");
    expect(out).not.toContain("o\u2018ttizda da");
    expect(out).toContain("ming ikki yuz ellik dollar ellik sent");
    expect(out).toContain("ey ay");
    expect(out).toContain("O\u2018zbekiston Respublikasi");
    expect(out).toContain("ellik foiz");
  });

  it("parses Uzbek audio tags and pause tags without reading them aloud", () => {
    const segments = parseAudioTags("[xursand] Assalomu alaykum! [pauza: 0.8s] [pichirlab] Bu sir.");
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      text: "Assalomu alaykum!",
      emotion: "happy",
      pauseAfterMs: 800,
      elevenLabsTag: "[cheerful]",
    });
    expect(segments[1]).toMatchObject({
      text: "Bu sir.",
      emotion: "whisper",
      elevenLabsTag: "[whispering]",
    });
  });

  it("chunks long complex Uzbek text without breaking mid-word", () => {
    const longSentence =
      "Bugun biz juda muhim va murakkab masalani batafsil ko\u2018rib chiqamiz, chunki kelajakda sun\u2019iy intellekt texnologiyalari ta\u2019lim va biznes sohalarini tubdan o\u2018zgartiradi; biroq, bu jarayonni ehtiyotkorlik bilan rejalashtirish kerak, aksincha noto\u2018g\u2018ri qarorlar ko\u2018p vaqt yo\u2018qotishga olib kelishi mumkin.";
    const plan = buildSpeechPlan(longSentence, { maxChars: 110 });
    expect(plan.chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of plan.chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(115);
      expect(chunk.text.startsWith(" ")).toBe(false);
    }
    expect(plan.estimatedDurationSec).toBeGreaterThan(5);
  });

  it("applies custom pronunciation dictionary rules", () => {
    const out = normalizeUzbekText("Biz OvozLab platformasini yaratdik.", {
      customRules: [{ pattern: "OvozLab", replacement: "Ovoz Lab" }],
    });
    expect(out).toBe("Biz Ovoz Lab platformasini yaratdik.");
  });
});
