import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { MemeMoodId } from "./memes.js";

const execFileAsync = promisify(execFile);

export interface OvozLabSfxSpec {
  id: string;
  slug: string;
  title: string;
  aliases: string[];
  moods: MemeMoodId[];
  color: string;
  durationSec: number;
  descriptionUz: string;
  ffmpegArgs: (outPath: string) => string[];
}

export const OVOZLAB_ORIGINAL_SFX: OvozLabSfxSpec[] = [
  {
    id: "ovz-whoosh",
    slug: "ovz-whoosh",
    title: "Whoosh (OvozLab)",
    aliases: ["whoosh", "vush", "swish", "transition whoosh", "ovozlab whoosh", "o'tish"],
    moods: ["effect"],
    color: "#E85D2F",
    durationSec: 0.68,
    descriptionUz: "Silliq kino o‘tish (transition) whoosh effekti — 100% OvozLab original.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.95:duration=0.68",
      "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.75:duration=0.68",
      "-f", "lavfi", "-i", "aevalsrc='0.35*sin(2*PI*(70+180*(t/0.68))*t)*sin(PI*t/0.68)':s=24000:d=0.68",
      "-filter_complex",
      "[0:a]highpass=f=140,lowpass=f=1400,afade=t=in:st=0:d=0.22:curve=qsin,afade=t=out:st=0.22:d=0.46:curve=exp,volume=2.0[lo];[1:a]bandpass=f=2200:t=h:w=1800,afade=t=in:st=0.06:d=0.22:curve=qsin,afade=t=out:st=0.28:d=0.40:curve=exp,volume=1.35[hi];[lo][hi][2:a]amix=inputs=3:normalize=0,afade=t=out:st=0.58:d=0.10,alimiter=limit=0.86:attack=2:release=50:level=disabled[outa]",
      "-map", "[outa]", "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-whoosh-fast",
    slug: "ovz-whoosh-fast",
    title: "Whoosh Fast (OvozLab)",
    aliases: ["fast whoosh", "whoosh fast", "whip", "quick whoosh", "tez whoosh"],
    moods: ["effect"],
    color: "#F97316",
    durationSec: 0.32,
    descriptionUz: "Qisqa, tez kadr almashish whoosh effekti.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.9:duration=0.32",
      "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.85:duration=0.32",
      "-filter_complex",
      "[0:a]bandpass=f=2100:t=h:w=1600,afade=t=in:st=0.02:d=0.08:curve=qsin,afade=t=out:st=0.10:d=0.22:curve=exp,volume=1.45[hi];[1:a]highpass=f=220,lowpass=f=1200,afade=t=in:st=0:d=0.07:curve=qsin,afade=t=out:st=0.08:d=0.24:curve=exp,volume=1.8[lo];[lo][hi]amix=inputs=2:normalize=0,afade=t=out:st=0.26:d=0.06,alimiter=limit=0.86:attack=2:release=40:level=disabled[outa]",
      "-map", "[outa]", "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-boom",
    slug: "ovz-boom",
    title: "Cinematic Boom (OvozLab)",
    aliases: ["boom", "sub boom", "cinematic boom", "bass drop", "zarba", "shok boom", "ovozlab boom"],
    moods: ["shock", "drama"],
    color: "#DC2626",
    durationSec: 1.5,
    descriptionUz: "Chuqur kino sub-bas zarbasi (shok va drama lahzalari uchun).",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.9*sin(2*PI*(95*exp(-3.4*t)+34)*t)*exp(-2.1*t)+0.25*sin(2*PI*(190*exp(-5*t)+68)*t)*exp(-4.5*t):s=24000:d=1.5",
      "-af",
      "lowpass=f=280,afade=t=in:st=0:d=0.008,afade=t=out:st=1.2:d=0.3,alimiter=limit=0.88:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-riser",
    slug: "ovz-riser",
    title: "Suspense Riser (OvozLab)",
    aliases: ["riser", "suspense riser", "tension", "build up", "sirli riser", "intriga"],
    moods: ["suspense", "drama"],
    color: "#7C3AED",
    durationSec: 2.2,
    descriptionUz: "Taranglikni oshirib boruvchi sirli riser (kulminatsiyadan oldin).",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.55*sin(2*PI*(90+240*(t/2.2)*(t/2.2))*t)+0.25*sin(2*PI*(135+360*(t/2.2)*(t/2.2))*t):s=24000:d=2.2",
      "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.35:duration=2.2",
      "-filter_complex",
      "[1:a]bandpass=f=1600:t=h:w=1400,volume=1.35[n];[0:a][n]amix=inputs=2:normalize=0,afade=t=in:st=0:d=1.95:curve=qsin,afade=t=out:st=2.12:d=0.08,alimiter=limit=0.84:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-pop",
    slug: "ovz-pop",
    title: "Clean Pop (OvozLab)",
    aliases: ["pop", "bubble pop", "ui pop", "caption pop"],
    moods: ["effect"],
    color: "#06B6D4",
    durationSec: 0.16,
    descriptionUz: "Subtitr/stiker chiqishi uchun toza pop effekti.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.85*sin(2*PI*(240+520*t/0.16)*t)*exp(-22*t):s=24000:d=0.16",
      "-af", "afade=t=in:st=0:d=0.004,afade=t=out:st=0.12:d=0.04,alimiter=limit=0.85:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-ding",
    slug: "ovz-ding",
    title: "Bell Ding (OvozLab)",
    aliases: ["ding", "bell", "notification", "qo'ng'iroq", "correct"],
    moods: ["victory", "effect"],
    color: "#EAB308",
    durationSec: 0.9,
    descriptionUz: "To‘g‘ri javob va muhim nuqta uchun tiniq qo‘ng‘iroqcha (ding).",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.55*sin(2*PI*1318.5*t)*exp(-4.2*t)+0.28*sin(2*PI*2637*t)*exp(-6.5*t)+0.15*sin(2*PI*3955*t)*exp(-9*t):s=24000:d=0.9",
      "-af", "afade=t=in:st=0:d=0.004,afade=t=out:st=0.72:d=0.18,alimiter=limit=0.85:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-chime",
    slug: "ovz-chime",
    title: "Success Chime (OvozLab)",
    aliases: ["chime", "success", "win chime", "galaba ovozi", "tada"],
    moods: ["victory"],
    color: "#10B981",
    durationSec: 1.1,
    descriptionUz: "G‘alaba va xushxabar uchun iliq 3-notali akkord.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i",
      "aevalsrc='(0.45*sin(2*PI*523.25*t)*exp(-3.5*t))+if(gt(t,0.11),0.45*sin(2*PI*659.25*(t-0.11))*exp(-3.5*(t-0.11)),0)+if(gt(t,0.22),0.5*sin(2*PI*783.99*(t-0.22))*exp(-3.0*(t-0.22)),0)':s=24000:d=1.1",
      "-af", "afade=t=in:st=0:d=0.005,afade=t=out:st=0.9:d=0.2,alimiter=limit=0.85:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-glitch",
    slug: "ovz-glitch",
    title: "Digital Glitch (OvozLab)",
    aliases: ["glitch", "tv glitch", "static", "error glitch", "signal"],
    moods: ["effect", "shock"],
    color: "#3B82F6",
    durationSec: 0.42,
    descriptionUz: "Tez raqamli uzilish / kadr sakrashi (glitch) effekti.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc='0.5*sin(2*PI*(180+900*floor(18*t)/18)*t)*gt(sin(2*PI*24*t),0)+0.35*sin(2*PI*620*t)*lt(sin(2*PI*38*t),-0.2)':s=24000:d=0.42",
      "-af", "highpass=f=180,afade=t=in:st=0:d=0.005,afade=t=out:st=0.35:d=0.07,alimiter=limit=0.82:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-thud",
    slug: "ovz-thud",
    title: "Punchy Thud (OvozLab)",
    aliases: ["thud", "hit", "punch", "impact", "zarb"],
    moods: ["shock", "angry"],
    color: "#B91C1C",
    durationSec: 0.45,
    descriptionUz: "Qattiq va qisqa past chastotali zarba (punch / impact).",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.95*sin(2*PI*(140*exp(-14*t)+46)*t)*exp(-9.5*t):s=24000:d=0.45",
      "-af", "lowpass=f=450,afade=t=in:st=0:d=0.004,afade=t=out:st=0.32:d=0.13,alimiter=limit=0.88:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-fail-buzz",
    slug: "ovz-fail-buzz",
    title: "Wrong Buzzer (OvozLab)",
    aliases: ["wrong", "buzzer", "fail buzz", "xato ovozi", "wrong answer"],
    moods: ["fail", "cringe"],
    color: "#EF4444",
    durationSec: 0.65,
    descriptionUz: "Xato javob / fail lahzasi uchun klassik buzzer.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.38*sgn(sin(2*PI*145*t))+0.35*sgn(sin(2*PI*152*t)):s=24000:d=0.65",
      "-af", "lowpass=f=900,afade=t=in:st=0:d=0.01,afade=t=out:st=0.52:d=0.13,alimiter=limit=0.8:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-sad-horn",
    slug: "ovz-sad-horn",
    title: "Sad Wah-Wah (OvozLab)",
    aliases: ["wah wah", "sad horn", "sad trombone style", "fail horn", "xafa horn"],
    moods: ["sad", "fail"],
    color: "#6366F1",
    durationSec: 1.9,
    descriptionUz: "Kulgili omadsizlik / tushkunlik uchun pasayib boruvchi horn.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i",
      "aevalsrc='if(lt(t,0.42),0.45*sin(2*PI*311*t)+0.2*sin(2*PI*622*t),if(lt(t,0.84),0.45*sin(2*PI*293.66*t)+0.2*sin(2*PI*587.33*t),if(lt(t,1.26),0.45*sin(2*PI*277.18*t)+0.2*sin(2*PI*554.37*t),0.45*sin(2*PI*(261.63-16*(t-1.26)+4*sin(2*PI*6*t))*t)+0.18*sin(2*PI*523.25*t))))':s=24000:d=1.9",
      "-af", "highpass=f=70,lowpass=f=1200,afade=t=in:st=0:d=0.02,afade=t=out:st=1.55:d=0.35,alimiter=limit=0.82:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-heartbeat",
    slug: "ovz-heartbeat",
    title: "Heartbeat (OvozLab)",
    aliases: ["heartbeat", "yurak", "pulse", "yurak urishi"],
    moods: ["suspense", "drama"],
    color: "#BE123C",
    durationSec: 1.8,
    descriptionUz: "Tarang drama/triller sahnasi uchun yurak urishi.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i",
      "aevalsrc='0.9*sin(2*PI*62*t)*exp(-14*mod(t,0.9))+0.65*sin(2*PI*52*t)*if(gt(mod(t,0.9),0.22),exp(-16*(mod(t,0.9)-0.22)),0)':s=24000:d=1.8",
      "-af", "highpass=f=25,lowpass=f=220,afade=t=in:st=0:d=0.01,afade=t=out:st=1.6:d=0.2,alimiter=limit=0.88:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-alarm",
    slug: "ovz-alarm",
    title: "Alert Beep (OvozLab)",
    aliases: ["alarm", "alert", "beep", "warning", "ogohlantirish"],
    moods: ["shock", "suspense"],
    color: "#F59E0B",
    durationSec: 0.72,
    descriptionUz: "Diqqatni tortuvchi 2 martalik ogohlantirish signali.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i",
      "aevalsrc='0.45*sin(2*PI*980*t)*gt(sin(2*PI*6*t),0.1)':s=24000:d=0.72",
      "-af", "afade=t=in:st=0:d=0.008,afade=t=out:st=0.64:d=0.08,alimiter=limit=0.82:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-click",
    slug: "ovz-click",
    title: "UI Click (OvozLab)",
    aliases: ["click", "tap", "button", "tugma"],
    moods: ["effect"],
    color: "#64748B",
    durationSec: 0.08,
    descriptionUz: "Aniq va toza tugma bosish (click) effekti.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "aevalsrc=0.8*sin(2*PI*1600*t)*exp(-65*t):s=24000:d=0.08",
      "-af", "afade=t=in:st=0:d=0.002,afade=t=out:st=0.05:d=0.03,alimiter=limit=0.85:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
  {
    id: "ovz-shutter",
    slug: "ovz-shutter",
    title: "Camera Shutter (OvozLab)",
    aliases: ["shutter", "camera", "photo", "snap", "foto"],
    moods: ["effect"],
    color: "#0EA5E9",
    durationSec: 0.24,
    descriptionUz: "Fotoapparat/skrinshot kadr olish effekti.",
    ffmpegArgs: (out) => [
      "-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.95:duration=0.24",
      "-af",
      "bandpass=f=2400:t=h:w=2200,aeval='val(0)*(if(lt(t,0.035),exp(-70*t),if(between(t,0.07,0.12),exp(-55*(t-0.07)),0)))',volume=2.4,alimiter=limit=0.85:attack=1:release=30:level=disabled",
      "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", out,
    ],
  },
];

const wavCache = new Map<string, Buffer>();

export function findOvozLabSfx(rawQuery: string): OvozLabSfxSpec | undefined {
  const q = rawQuery.trim().toLowerCase().replace(/^ovozlab[:\s-]*/i, "");
  if (!q) return undefined;
  if (q.startsWith("ovz-")) {
    return OVOZLAB_ORIGINAL_SFX.find((s) => s.id === q || s.slug === q);
  }
  const clean = q.replace(/\s*\(ovozlab\)\s*/i, "").trim();
  const exact = OVOZLAB_ORIGINAL_SFX.find(
    (s) =>
      s.title.toLowerCase() === q ||
      s.title.toLowerCase().replace(/\s*\(ovozlab\)\s*/i, "") === clean ||
      s.aliases.some((a) => a === clean)
  );
  return exact;
}

export function searchOvozLabSfx(query?: string, mood?: string): OvozLabSfxSpec[] {
  const q = (query || "").trim().toLowerCase();
  const m = (mood || "").trim().toLowerCase();
  return OVOZLAB_ORIGINAL_SFX.filter((s) => {
    const moodOk = !m || s.moods.includes(m as MemeMoodId);
    if (!moodOk) return false;
    if (!q) return true;
    return (
      s.title.toLowerCase().includes(q) ||
      s.slug.includes(q) ||
      s.descriptionUz.toLowerCase().includes(q) ||
      s.aliases.some((a) => a.includes(q) || q.includes(a))
    );
  });
}

export async function renderOvozLabSfxWav(
  spec: OvozLabSfxSpec,
  ffmpegPath = "ffmpeg"
): Promise<{ buffer: Buffer; durationMs: number }> {
  const cached = wavCache.get(spec.id);
  if (cached) {
    return { buffer: cached, durationMs: Math.round(spec.durationSec * 1000) };
  }
  const dir = await mkdtemp(join(tmpdir(), "ovz-sfx-"));
  const outPath = join(dir, `${spec.id}.wav`);
  try {
    await execFileAsync(
      ffmpegPath,
      ["-y", "-hide_banner", "-loglevel", "error", "-threads", "1", ...spec.ffmpegArgs(outPath)],
      { timeout: 15_000, windowsHide: true }
    );
    const buffer = await readFile(outPath);
    wavCache.set(spec.id, buffer);
    return { buffer, durationMs: Math.round(spec.durationSec * 1000) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function renderOvozLabSfxMp3(
  spec: OvozLabSfxSpec,
  ffmpegPath = "ffmpeg"
): Promise<Buffer> {
  const { buffer: wav } = await renderOvozLabSfxWav(spec, ffmpegPath);
  const dir = await mkdtemp(join(tmpdir(), "ovz-sfx-mp3-"));
  const inPath = join(dir, "in.wav");
  const outPath = join(dir, "out.mp3");
  try {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(inPath, wav);
    await execFileAsync(
      ffmpegPath,
      [
        "-y", "-hide_banner", "-loglevel", "error", "-threads", "1",
        "-i", inPath, "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000", "-ac", "1", outPath,
      ],
      { timeout: 15_000, windowsHide: true }
    );
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
