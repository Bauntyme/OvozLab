import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_EMOTIONS, resolveEmotion } from "@ovozlab/uzbek-nlp";
import {
  BUILTIN_VOICES,
  GAPIRING_VOICES,
  NAVOIY_VOICES,
  computeCacheKey,
  findFallbackHfVoice,
  parseWavDurationMs,
  prepareTextForGapiring,
  resolveDialogueLinePlan,
  resolveGapiringMarks,
  resolveProvider,
  resolveVoiceById,
  shutdownGapiringWorker,
  synthesizeWithGapiring,
  translateTagsForGapiring,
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

  it("parses PCM WAV duration accurately without spawning ffmpeg", () => {
    const sampleRate = 24000;
    const channels = 1;
    const bitsPerSample = 16;
    const samples = 12000; // exactly 500ms
    const dataSize = samples * channels * (bitsPerSample / 8);
    const wav = Buffer.alloc(44 + dataSize);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + dataSize, 4);
    wav.write("WAVE", 8);
    wav.write("fmt ", 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); // PCM
    wav.writeUInt16LE(channels, 22);
    wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
    wav.writeUInt16LE(channels * (bitsPerSample / 8), 32);
    wav.writeUInt16LE(bitsPerSample, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(dataSize, 40);

    expect(parseWavDurationMs(wav)).toBe(500);
    expect(parseWavDurationMs(Buffer.from("not a wav"))).toBe(0);
    expect(parseWavDurationMs(Buffer.alloc(10))).toBe(0);
  });

  it("reuses a single warm Gapiring worker across requests and handles errors cleanly", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ovozlab-worker-test-"));
    const scriptPath = join(dir, "fake_worker.py");
    const fakeScript = [
      "import json, os, sys",
      "SENTINEL = 'OVOZLAB_JSON:'",
      "sys.stdout.write(SENTINEL + json.dumps({'ready': True}) + '\\n')",
      "sys.stdout.flush()",
      "calls = 0",
      "for line in sys.stdin:",
      "    msg = json.loads(line)",
      "    calls += 1",
      "    text = msg['payload'].get('text', '')",
      "    if text == 'FAILSENTINEL':",
      "        sys.stdout.write(SENTINEL + json.dumps({'id': msg['id'], 'ok': False, 'error': 'Bad text'}) + '\\n')",
      "        sys.stdout.flush()",
      "        continue",
      "    out = msg['outPath']",
      "    # Encode pid + calls into dummy wav bytes so caller proves worker reuse",
      "    data = f'RIFF{os.getpid()}:{calls}:'.encode('utf-8').ljust(160, b'0')",
      "    open(out, 'wb').write(data)",
      "    sys.stdout.write(SENTINEL + json.dumps({'id': msg['id'], 'ok': True, 'durationSec': 0.5, 'model': 'edge'}) + '\\n')",
      "    sys.stdout.flush()",
    ].join("\n");
    await writeFile(scriptPath, fakeScript, "utf-8");

    const cfg = {
      defaultProvider: "gapiring" as const,
      gapiringEnabled: true,
      gapiringPython: process.platform === "win32" ? "python" : "python3",
      gapiringScriptPath: scriptPath,
    };

    try {
      const r1 = await synthesizeWithGapiring({ text: "Salom", voice: GAPIRING_VOICES[0], config: cfg });
      const r2 = await synthesizeWithGapiring({ text: "Yana salom", voice: GAPIRING_VOICES[1], config: cfg });
      const tag1 = r1.buffer.toString("utf-8").match(/RIFF(\d+):(\d+):/);
      const tag2 = r2.buffer.toString("utf-8").match(/RIFF(\d+):(\d+):/);
      expect(tag1).toBeTruthy();
      expect(tag2).toBeTruthy();
      // Exact same PID & incremented call count = warm reuse verified!
      expect(tag1![1]).toBe(tag2![1]);
      expect(Number(tag2![2])).toBe(Number(tag1![2]) + 1);

      await expect(
        synthesizeWithGapiring({ text: "FAILSENTINEL", voice: GAPIRING_VOICES[0], config: cfg })
      ).rejects.toThrow(/Bad text/);

      // Worker stays alive & healthy after an error
      const r3 = await synthesizeWithGapiring({ text: "Keyingi", voice: GAPIRING_VOICES[0], config: cfg });
      const tag3 = r3.buffer.toString("utf-8").match(/RIFF(\d+):(\d+):/);
      expect(tag3![1]).toBe(tag1![1]);
    } finally {
      shutdownGapiringWorker();
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("maps all 31 emotions (including 9 drama moods) and native tags safely for Gapiring v2", () => {
    const ROLE_MANNERS: Record<string, Set<string>> = {
      operator: new Set(["neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "persuasive", "brisk", "serious"]),
      assistant: new Set(["neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing", "serious"]),
      assistant_formal: new Set(["neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing", "serious"]),
      narrator: new Set(["book", "article", "news", "tale"]),
      emotional: new Set(["angry", "upset", "irritated", "worried", "tired", "sceptical", "confused", "hurried", "joking", "grateful", "curious", "friendly", "calm", "elderly"]),
    };
    const HESITANT = new Set(["neutral", "warm", "cheerful", "empathetic", "calm", "dictation", "soothing"]);

    expect(ALL_EMOTIONS.length).toBe(31);
    expect(resolveEmotion("dramalik")).toBe("drama");
    expect(resolveEmotion("kino")).toBe("drama");
    expect(resolveEmotion("qo'rqinchli")).toBe("fearful");
    expect(resolveEmotion("tragik")).toBe("heartbroken");
    expect(resolveEmotion("ertak")).toBe("storyteller");
    expect(resolveEmotion("qahramonona")).toBe("heroic");
    expect(resolveEmotion("monolog")).toBe("monologue");

    for (const voice of GAPIRING_VOICES) {
      for (const emotion of ALL_EMOTIONS) {
        for (const speed of [0.8, 1.0, 1.2]) {
          for (const naturalPauses of [false, true]) {
            const m = resolveGapiringMarks(voice, emotion, speed, naturalPauses);
            expect(ROLE_MANNERS[m.role]?.has(m.manner), `${voice.id}/${emotion}/${m.role}/${m.manner}`).toBe(true);
            expect(m.pauseSec).toBeGreaterThanOrEqual(0.05);
            expect(m.pauseSec).toBeLessThanOrEqual(1.0);
            const optCount = (m.pace ? 1 : 0) + (m.serious ? 1 : 0) + (m.hesitant ? 1 : 0);
            expect(optCount).toBeLessThanOrEqual(1);
            if (m.serious) {
              expect(m.role).toBe("narrator");
              expect(["article", "news"]).toContain(m.manner);
            }
            if (m.hesitant) {
              expect(m.role).toBe("assistant");
              expect(HESITANT.has(m.manner)).toBe(true);
            }
          }
        }
      }
    }

    const translated = translateTagsForGapiring(
      "[iliq] Salom! [nafas] Qalaysan? [kulib] Zo‘r! [xo‘rsinib] [pauza: 0.8s] [drama] Tayyor."
    );
    expect(translated).toBe("Salom! [breath] Qalaysan? [laugh] Zo‘r! [sigh] [pause] Tayyor.");

    const heartbroken = translateTagsForGapiring("U ketdi... Endi qaytmaydi.", "heartbroken");
    expect(heartbroken).not.toContain("[sigh]");
    expect(heartbroken).not.toContain("[breath]");
    expect(heartbroken).toBe("U ketdi. Endi qaytmaydi.");

    // Ovoz kimligi saqlanishi: drama/storyteller -> narrator/tale, monologue -> narrator/book
    expect(resolveGapiringMarks(GAPIRING_VOICES[0], "drama", 1.0)).toMatchObject({ role: "narrator", manner: "tale" });
    expect(resolveGapiringMarks(GAPIRING_VOICES[0], "monologue", 1.0)).toMatchObject({ role: "narrator", manner: "book" });
    expect(resolveGapiringMarks(GAPIRING_VOICES[5], "neutral", 1.0)).toMatchObject({ role: "narrator", manner: "news", serious: true });
    // Shahnoza (assistant/warm) neutral'da o'z iliq uslubini saqlaydi!
    const shahnoza = GAPIRING_VOICES.find((v) => v.id === "gp-f1-warm")!;
    expect(resolveGapiringMarks(shahnoza, "neutral", 1.0)).toMatchObject({ role: "assistant", manner: "warm" });
  });

  it("prepares tricky Uzbek/Cyrillic/currency/time/symbol text cleanly for Gapiring while keeping tags & brands", () => {
    const prepared = prepareTextForGapiring(
      "Ассалому алайкум! [pauza] 2026-yil 30-dekabr soat 09:05 da \\$1,250.50 va €200, havo -15°C, O‘zR loyihasi Google Lens va IELTS 7.5, tel: +998 90 123 45 67; №5 maktab."
    );
    expect(prepared).not.toMatch(/\d/);
    expect(prepared).not.toMatch(/[\\€°№;]/);
    expect(prepared).toContain("[pause]");
    expect(prepared).toContain("Assalomu alaykum!");
    expect(prepared).toContain("ikki ming yigirma oltinchi yil");
    expect(prepared).toContain("soat to'qqiz nol beshda");
    expect(prepared).toContain("ming ikki yuz ellik dollar ellik sent");
    expect(prepared).toContain("ikki yuz yevro");
    expect(prepared).toContain("minus o'n besh daraja Selsiy");
    expect(prepared).toContain("O'zbekiston Respublikasi");
    expect(prepared).toContain("Google Lens");
    expect(prepared).toContain("IELTS yetti butun o'ndan besh");
    expect(prepared).toContain("plyus to'qqiz yuz to'qson sakkiz");
    expect(prepared).toContain("raqam besh maktab");
  });
});
