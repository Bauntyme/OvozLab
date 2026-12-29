import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

const execFileAsync = promisify(execFile);

export interface GapiringSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  emotion?: EmotionKey;
  speed?: number;
  config: ProviderConfig;
  normalize?: boolean;
}

function resolveGapiringMarks(voice: VoiceInfo, emotion: EmotionKey | undefined, speed: number) {
  let role = voice.gapiringRole || "narrator";
  let manner = voice.gapiringManner || "news";
  let serious = Boolean(voice.gapiringSerious);
  let pace: "slow" | "fast" | undefined = voice.gapiringPace;

  // Foydalanuvchi tezlikni sezilarli o'zgartirgan bo'lsa (va serious bilan to'qnashmasa)
  if (!serious) {
    if (speed <= 0.88 && (role === "operator" || role === "assistant" || role === "assistant_formal" || (role === "narrator" && manner === "article"))) {
      pace = "slow";
    } else if (speed >= 1.15 && (role === "operator" || role === "assistant" || role === "assistant_formal" || (role === "narrator" && manner === "news"))) {
      pace = "fast";
    }
  }

  // Hissiyot teglari (faqat narrator bo'lmaganda yoki serious o'rnatilmaganida)
  if (emotion === "serious" && (role === "operator" || role === "assistant" || role === "assistant_formal")) {
    manner = "serious";
    pace = undefined;
  } else if (emotion === "serious" && role === "narrator" && (manner === "news" || manner === "article")) {
    serious = true;
    pace = undefined;
  } else if (emotion === "warm" && (role === "operator" || role === "assistant" || role === "assistant_formal")) {
    manner = "warm";
  } else if (emotion === "calm" && (role === "operator" || role === "assistant" || role === "assistant_formal")) {
    manner = "calm";
  }

  // Bir vaqtning o'zida serious=True va pace bo'lmasin
  if (serious && role === "narrator" && (manner === "article" || manner === "news")) {
    pace = undefined;
  } else {
    serious = false;
  }

  return { role, manner, serious, pace };
}

function getScriptPath(): string {
  return resolve(process.cwd(), "scripts/gapiring_synth.py");
}

export async function synthesizeWithGapiring(
  options: GapiringSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const pythonBin = options.config.gapiringPython || "python3";
  const scriptPath = options.config.gapiringScriptPath || getScriptPath();
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-gapiring-"));
  const payloadPath = join(dir, "payload.json");
  const outPath = join(dir, "out.wav");

  const speed = options.speed ?? 1.0;
  const marks = resolveGapiringMarks(options.voice, options.emotion, speed);

  try {
    await writeFile(
      payloadPath,
      JSON.stringify({
        text: options.text,
        voice: options.voice.providerVoiceId,
        model: options.config.gapiringModel || "edge",
        role: marks.role,
        manner: marks.manner,
        serious: marks.serious,
        pace: marks.pace,
        normalize: options.normalize === false ? null : "literary",
      }),
      "utf-8"
    );

    await execFileAsync(pythonBin, [scriptPath, payloadPath, outPath], {
      timeout: 180_000,
      maxBuffer: 2 * 1024 * 1024,
      env: {
        ...process.env,
        ORT_DISABLE_TELEMETRY: "1",
        HF_HUB_DISABLE_TELEMETRY: "1",
      },
    });

    const buffer = await readFile(outPath);
    if (buffer.length < 100) {
      throw new Error("Gapiring v2 bo\u2018sh audio qaytardi.");
    }
    return { buffer, ext: "wav" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Gapiring v2 xatosi: ${msg}`);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
