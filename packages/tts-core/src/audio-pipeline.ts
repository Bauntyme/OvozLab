import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { AudioFormat } from "./types.js";

const execFileAsync = promisify(execFile);

export interface AudioSegmentBuffer {
  buffer: Buffer;
  ext: string;
  pauseAfterMs: number;
}

function parseDurationFromFfmpegStderr(stderr: string): number {
  const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
  if (!match) return 0;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  return Math.round((h * 3600 + m * 60 + s) * 1000);
}

export async function probeAudioDurationMs(
  buffer: Buffer,
  ext: string,
  ffmpegPath = "ffmpeg"
): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-probe-"));
  const filePath = join(dir, `audio.${ext}`);
  try {
    await writeFile(filePath, buffer);
    try {
      await execFileAsync(ffmpegPath, ["-hide_banner", "-i", filePath], {
        timeout: 15_000,
        windowsHide: true,
      });
      return 0;
    } catch (err: unknown) {
      const stderr =
        err && typeof err === "object" && "stderr" in err ? String((err as { stderr: unknown }).stderr) : "";
      return parseDurationFromFfmpegStderr(stderr);
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function formatArgsForOutput(format: AudioFormat): string[] {
  if (format === "wav") {
    return ["-c:a", "pcm_s16le", "-ar", "24000", "-ac", "1"];
  }
  if (format === "ogg") {
    // Telegram ovozli xabar uchun optimal Opus format
    return ["-c:a", "libopus", "-b:a", "64k", "-ar", "48000", "-ac", "1"];
  }
  return ["-c:a", "libmp3lame", "-b:a", "192k", "-ar", "44100", "-ac", "1"];
}

/**
 * Bir nechta audio bo'laklarni tabiiy pauza va ffmpeg loudnorm (-16 LUFS) bilan
 * bitta tiniq faylga birlashtiradi.
 */
export async function stitchAndMasterAudio(
  segments: AudioSegmentBuffer[],
  format: AudioFormat,
  ffmpegPath = "ffmpeg"
): Promise<{ buffer: Buffer; durationMs: number }> {
  if (segments.length === 0) {
    throw new Error("Birlashtirish uchun audio bo'lak topilmadi.");
  }

  const dir = await mkdtemp(join(tmpdir(), "ovozlab-stitch-"));
  try {
    const normalizedWavPaths: string[] = [];

    // Har bir segmentni 24kHz mono WAV ga keltirib, klik bo'lmasligi uchun qisqa fade qo'yamiz
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const inPath = join(dir, `in_${i}.${seg.ext.replace(/[^a-z0-9]/gi, "") || "bin"}`);
      const wavPath = join(dir, `norm_${i}.wav`);
      await writeFile(inPath, seg.buffer);

      // Yumshoq broadcast vocal mastering (robotik/metallik keskinlikni yumshatish + kliksiz fade)
      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          inPath,
          "-af",
          "afade=t=in:st=0:d=0.012,areverse,afade=t=in:st=0:d=0.022,areverse",
          "-ar",
          "24000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          wavPath,
        ],
        { timeout: 60_000, windowsHide: true }
      );
      normalizedWavPaths.push(wavPath);

      if (seg.pauseAfterMs > 0) {
        const silPath = join(dir, `sil_${i}.wav`);
        const sec = (seg.pauseAfterMs / 1000).toFixed(3);
        await execFileAsync(
          ffmpegPath,
          [
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=24000:cl=mono",
            "-t",
            sec,
            "-c:a",
            "pcm_s16le",
            silPath,
          ],
          { timeout: 30_000, windowsHide: true }
        );
        normalizedWavPaths.push(silPath);
      }
    }

    const concatListPath = join(dir, "concat.txt");
    const concatContent = normalizedWavPaths
      .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
      .join("\n");
    await writeFile(concatListPath, concatContent, "utf8");

    const outPath = join(dir, `final.${format}`);
    const masterChain =
      "highpass=f=75,equalizer=f=240:t=q:w=1.2:g=1.2,equalizer=f=7200:t=q:w=1.8:g=-1.5,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11";
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatListPath,
        "-af",
        masterChain,
        ...formatArgsForOutput(format),
        outPath,
      ],
      { timeout: 120_000, windowsHide: true }
    );

    const buffer = await readFile(outPath);
    const durationMs = await probeAudioDurationMs(buffer, format, ffmpegPath);
    return { buffer, durationMs };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function isFfmpegAvailable(ffmpegPath = "ffmpeg"): Promise<boolean> {
  try {
    await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}
