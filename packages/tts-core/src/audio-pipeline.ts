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
    // Telegram ovozli xabar uchun tiniq Opus (96k mono 48kHz = 2x24kHz butun nisbat!)
    return ["-c:a", "libopus", "-b:a", "96k", "-ar", "48000", "-ac", "1"];
  }
  // 48kHz = 2x24kHz butun nisbat; compression_level 0 = LAME eng aniq psixoakustik sifat
  return ["-c:a", "libmp3lame", "-b:a", "192k", "-compression_level", "0", "-ar", "48000", "-ac", "1"];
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

/**
 * PCM WAV buffer'dan peak amplitudani 0 ms ichida topib, xavfsiz linear gain (dB) qaytaradi.
 * Dinamik kompressor/loudnorm siz — tinch fonda shovqin va "taq-taq" kliklarni ko'tarmaydi!
 */
export function computeSafeLinearGainDb(buffer: Buffer, targetPeak = 26500, maxBoostDb = 5.0): number {
  if (buffer.length < 44) return 0;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    return 0;
  }
  let offset = 12;
  let dataStart = 0;
  let dataEnd = 0;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "data") {
      dataStart = bodyStart;
      dataEnd = Math.min(buffer.length, bodyStart + chunkSize);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize & 1);
  }
  if (dataEnd <= dataStart + 2) return 0;
  let peak = 0;
  for (let i = dataStart; i + 1 < dataEnd; i += 2) {
    const v = Math.abs(buffer.readInt16LE(i));
    if (v > peak) peak = v;
  }
  if (peak < 500) return 0;
  const db = 20 * Math.log10(targetPeak / peak);
  return Math.max(-3.0, Math.min(maxBoostDb, Number(db.toFixed(2))));
}

export type MasteringProfile = "standard" | "drama";

// Tiniq studiya mastering (chiziqli EQ — kompressor/loudnorm siz!):
// 310Hz loyqa bosimni yengil tozalaydi, 3.3kHz nutq ravonligini ochadi, 6.8kHz "sss" keskinligini yumshatadi.
// MUHIM: volume gain HAR DOIM alimiter'dan OLDIN qo'yiladi (aks holda clipping / "drlash" chiqadi!).
const MASTER_EQ_STANDARD =
  "highpass=f=85,lowpass=f=11500,equalizer=f=310:t=q:w=1.1:g=-1.6,equalizer=f=3300:t=q:w=1.0:g=2.0,equalizer=f=6800:t=q:w=2.2:g=-1.2";

const MASTER_EQ_DRAMA =
  "highpass=f=78,lowpass=f=11500,equalizer=f=160:t=q:w=1.1:g=0.4,equalizer=f=320:t=q:w=1.1:g=-1.4,equalizer=f=3200:t=q:w=1.0:g=1.8,equalizer=f=6800:t=q:w=2.2:g=-1.2";

// Inter-sample clipping (MP3/Opus decoder 0 dBFS dan oshib "tk" zarba berishi) oldini olish uchun -1.1 dBFS ceiling + xavfsiz attack/release!
const SAFE_LIMITER = "alimiter=limit=0.88:attack=3:release=80:level=disabled";

/**
 * Bir nechta audio bo'laklarni tabiiy pauza va tiniq chiziqli (linear) mastering bilan
 * bitta faylga birlashtiradi.
 * Bitta bo'lak (pauseAfterMs === 0) uchun tezkor 1-pass ffmpeg ishlaydi (3x kam spawn!).
 */
export async function stitchAndMasterAudio(
  segments: AudioSegmentBuffer[],
  format: AudioFormat,
  ffmpegPath = "ffmpeg",
  profile: MasteringProfile = "standard"
): Promise<{ buffer: Buffer; durationMs: number }> {
  const eqChain = profile === "drama" ? MASTER_EQ_DRAMA : MASTER_EQ_STANDARD;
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
      const gainDb = ext.toLowerCase() === "wav" ? computeSafeLinearGainDb(seg.buffer, 22000, 4.0) : 0;
      const gainFilter = Math.abs(gainDb) >= 0.25 ? `,volume=${gainDb}dB` : "";
      const fadeFilter =
        srcDurationMs > 60
          ? `afade=t=in:st=0:d=0.015,afade=t=out:st=${((srcDurationMs - 28) / 1000).toFixed(3)}:d=0.028`
          : "afade=t=in:st=0:d=0.015";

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
          `${fadeFilter},${eqChain}${gainFilter},${SAFE_LIMITER}`,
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

    // Har bir segmentni 24kHz mono WAV ga keltirib, klik bo'lmasligi uchun qisqa fade va tekis ovoz darajasi qo'yamiz
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const ext = seg.ext.replace(/[^a-z0-9]/gi, "") || "bin";
      const inPath = join(dir, `in_${i}.${ext}`);
      const wavPath = join(dir, `norm_${i}.wav`);
      await writeFile(inPath, seg.buffer);

      const srcDurationMs = ext.toLowerCase() === "wav" ? parseWavDurationMs(seg.buffer) : 0;
      const gainDb = ext.toLowerCase() === "wav" ? computeSafeLinearGainDb(seg.buffer, 22000, 4.0) : 0;
      const gainFilter = Math.abs(gainDb) >= 0.25 ? `,volume=${gainDb}dB` : "";
      const fadeFilter =
        srcDurationMs > 60
          ? `afade=t=in:st=0:d=0.015,afade=t=out:st=${((srcDurationMs - 28) / 1000).toFixed(3)}:d=0.028`
          : "afade=t=in:st=0:d=0.015,areverse,afade=t=in:st=0:d=0.028,areverse";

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
          `${fadeFilter}${gainFilter},${SAFE_LIMITER}`,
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
        `${eqChain},${SAFE_LIMITER}`,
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
