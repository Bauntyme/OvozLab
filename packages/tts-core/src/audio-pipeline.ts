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
 * PCM WAV buffer'dan davomiylikni ffmpeg chaqirmasdan 0 ms ichida o'qiydi.
 */
export function parseWavDurationMs(buffer: Buffer): number {
  if (buffer.length < 44) return 0;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    return 0;
  }
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt " && chunkSize >= 16 && bodyStart + 16 <= buffer.length) {
      byteRate = buffer.readUInt32LE(bodyStart + 8);
    } else if (chunkId === "data") {
      dataSize = Math.min(chunkSize, Math.max(0, buffer.length - bodyStart));
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize & 1);
  }
  if (byteRate <= 0 || dataSize <= 0) return 0;
  return Math.round((dataSize / byteRate) * 1000);
}

export type MasteringProfile = "standard" | "drama";

const MASTER_CHAIN_STANDARD =
  "highpass=f=70,equalizer=f=190:t=q:w=1.1:g=1.3,equalizer=f=3100:t=q:w=1.5:g=0.7,equalizer=f=6800:t=q:w=2.0:g=-1.6,acompressor=threshold=-19dB:ratio=2.2:attack=15:release=140:makeup=1.5dB,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11";

// Kino/drama mastering: chuqurroq ko'krak rezonansi, kengroq dinamika (pichir/baland kontrast!)
const MASTER_CHAIN_DRAMA =
  "highpass=f=60,equalizer=f=150:t=q:w=1.0:g=2.1,equalizer=f=360:t=q:w=1.8:g=-0.8,equalizer=f=3400:t=q:w=1.4:g=0.9,equalizer=f=6500:t=q:w=2.0:g=-1.4,acompressor=threshold=-22dB:ratio=2.6:attack=20:release=180:makeup=2.0dB,alimiter=limit=0.96,loudnorm=I=-15:TP=-1.2:LRA=13";

/**
 * Bir nechta audio bo'laklarni tabiiy pauza va ffmpeg loudnorm bilan
 * bitta tiniq faylga birlashtiradi.
 * Bitta bo'lak (pauseAfterMs === 0) uchun tezkor 1-pass ffmpeg ishlaydi (3x kam spawn!).
 */
export async function stitchAndMasterAudio(
  segments: AudioSegmentBuffer[],
  format: AudioFormat,
  ffmpegPath = "ffmpeg",
  profile: MasteringProfile = "standard"
): Promise<{ buffer: Buffer; durationMs: number }> {
  const masterChain = profile === "drama" ? MASTER_CHAIN_DRAMA : MASTER_CHAIN_STANDARD;
  if (segments.length === 0) {
    throw new Error("Birlashtirish uchun audio bo'lak topilmadi.");
  }

  const dir = await mkdtemp(join(tmpdir(), "ovozlab-stitch-"));
  try {
    // === Tezkor 1-pass yo'l: bitta segment, pauzasiz (Gapiring v2 & qisqa TTS uchun) ===
    if (segments.length === 1 && segments[0].pauseAfterMs <= 0) {
      const seg = segments[0];
      const ext = seg.ext.replace(/[^a-z0-9]/gi, "") || "bin";
      const inPath = join(dir, `in_0.${ext}`);
      const outPath = join(dir, `final.${format}`);
      await writeFile(inPath, seg.buffer);

      const srcDurationMs = ext.toLowerCase() === "wav" ? parseWavDurationMs(seg.buffer) : 0;
      const fadeFilter =
        srcDurationMs > 60
          ? `afade=t=in:st=0:d=0.012,afade=t=out:st=${((srcDurationMs - 22) / 1000).toFixed(3)}:d=0.022`
          : "afade=t=in:st=0:d=0.012";

      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-threads",
          "1",
          "-i",
          inPath,
          "-af",
          `${fadeFilter},${masterChain}`,
          ...formatArgsForOutput(format),
          outPath,
        ],
        { timeout: 120_000, windowsHide: true }
      );

      const buffer = await readFile(outPath);
      const durationMs =
        srcDurationMs > 0 ? srcDurationMs : await probeAudioDurationMs(buffer, format, ffmpegPath);
      return { buffer, durationMs };
    }

    const normalizedWavPaths: string[] = [];
    let totalDurationMs = 0;

    // Har bir segmentni 24kHz mono WAV ga keltirib, klik bo'lmasligi uchun qisqa fade qo'yamiz
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const ext = seg.ext.replace(/[^a-z0-9]/gi, "") || "bin";
      const inPath = join(dir, `in_${i}.${ext}`);
      const wavPath = join(dir, `norm_${i}.wav`);
      await writeFile(inPath, seg.buffer);

      const srcDurationMs = ext.toLowerCase() === "wav" ? parseWavDurationMs(seg.buffer) : 0;
      const fadeFilter =
        srcDurationMs > 60
          ? `afade=t=in:st=0:d=0.012,afade=t=out:st=${((srcDurationMs - 22) / 1000).toFixed(3)}:d=0.022`
          : "afade=t=in:st=0:d=0.012,areverse,afade=t=in:st=0:d=0.022,areverse";

      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-threads",
          "1",
          "-i",
          inPath,
          "-af",
          fadeFilter,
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
      if (srcDurationMs > 0) {
        totalDurationMs += srcDurationMs;
      } else {
        totalDurationMs = -1;
      }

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
        if (totalDurationMs >= 0) totalDurationMs += seg.pauseAfterMs;
      }
    }

    const concatListPath = join(dir, "concat.txt");
    const concatContent = normalizedWavPaths
      .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
      .join("\n");
    await writeFile(concatListPath, concatContent, "utf8");

    const outPath = join(dir, `final.${format}`);
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        "1",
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
    const durationMs =
      totalDurationMs > 0 ? totalDurationMs : await probeAudioDurationMs(buffer, format, ffmpegPath);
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
