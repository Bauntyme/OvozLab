import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { VoiceInfo } from "../types.js";

const execFileAsync = promisify(execFile);

export interface EdgeSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  speed?: number; // 0.7 - 1.3
  pythonBin?: string;
}

function formatEdgeRate(speed: number, offsetPercent = 0): string {
  const total = Math.round((speed - 1) * 100 + offsetPercent);
  const clamped = Math.max(-45, Math.min(50, total));
  return clamped >= 0 ? `+${clamped}%` : `${clamped}%`;
}

function formatEdgePitch(pitchHz = 0): string {
  const clamped = Math.max(-20, Math.min(20, Math.round(pitchHz)));
  return clamped >= 0 ? `+${clamped}Hz` : `${clamped}Hz`;
}

/**
 * Python edge-tts CLI orqali xavfsiz (execFile + temp text file) sintez.
 * Qiz bola: uz-UZ-MadinaNeural | O'g'il bola: uz-UZ-SardorNeural
 */
export async function synthesizeWithEdgeTts(options: EdgeSynthesizeOptions): Promise<Buffer> {
  const pythonBin = options.pythonBin || "python3";
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-edge-"));
  const textPath = join(dir, "input.txt");
  const outPath = join(dir, "output.mp3");

  try {
    await writeFile(textPath, options.text, "utf8");
    const rate = formatEdgeRate(options.speed ?? 1, options.voice.edgeRateOffset ?? 0);
    const pitch = formatEdgePitch(options.voice.edgePitchHz ?? 0);

    // Windows'da python3 bo'lmasligi mumkin, python fallback qilamiz
    const candidates = pythonBin === "python3" && process.platform === "win32"
      ? ["python", "python3", "py"]
      : [pythonBin];

    let lastError: unknown;
    for (const bin of candidates) {
      try {
        await execFileAsync(
          bin,
          [
            "-m",
            "edge_tts",
            "--voice",
            options.voice.providerVoiceId,
            "--file",
            textPath,
            `--rate=${rate}`,
            `--pitch=${pitch}`,
            "--write-media",
            outPath,
          ],
          { timeout: 90_000, windowsHide: true }
        );
        return await readFile(outPath);
      } catch (err) {
        lastError = err;
      }
    }

    const msg = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`Edge-TTS xatosi: ${msg}`);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function isEdgeTtsAvailable(pythonBin = "python3"): Promise<boolean> {
  const candidates =
    pythonBin === "python3" && process.platform === "win32" ? ["python", "python3"] : [pythonBin];
  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ["-c", "import edge_tts"], { timeout: 6000, windowsHide: true });
      return true;
    } catch {
      continue;
    }
  }
  return false;
}
