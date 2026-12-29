import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface, type Interface } from "node:readline";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

const SENTINEL = "OVOZLAB_JSON:";
const DEFAULT_IDLE_SEC = Math.max(30, Number(process.env.GAPIRING_IDLE_SEC || 300));
const REQUEST_TIMEOUT_MS = 180_000;

export interface GapiringSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  emotion?: EmotionKey;
  speed?: number;
  naturalPauses?: boolean;
  normalizeStyle?: "literary" | "conversational";
  config: ProviderConfig;
  normalize?: boolean;
}

export interface GapiringMarks {
  role: "narrator" | "operator" | "assistant" | "assistant_formal" | "emotional";
  manner: string;
  serious: boolean;
  hesitant: boolean;
  pace?: "slow" | "fast";
}

interface WorkerResponse {
  id?: string;
  ready?: boolean;
  ok?: boolean;
  warmed?: boolean;
  error?: string;
  durationSec?: number;
  model?: string;
  genMs?: number;
  loadMs?: number;
  coldStart?: boolean;
}

interface PendingRequest {
  resolve: (res: WorkerResponse) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface WorkerState {
  child: ChildProcessWithoutNullStreams;
  rl: Interface;
  key: string;
  ready: Promise<void>;
  pending: Map<string, PendingRequest>;
  closed: boolean;
}

let activeWorker: WorkerState | null = null;
let queueTail: Promise<void> = Promise.resolve();
let warmingInFlight: Promise<void> | null = null;

const HESITANT_MANNERS = new Set([
  "neutral",
  "warm",
  "cheerful",
  "empathetic",
  "calm",
  "dictation",
  "soothing",
]);

const PACE_MANNERS_OPERATOR_ASSISTANT = new Set([
  "neutral",
  "warm",
  "cheerful",
  "calm",
  "persuasive",
]);

const EMOTIONAL_ONLY_MAP: Partial<Record<EmotionKey, string>> = {
  sad: "upset",
  angry: "angry",
  surprised: "curious",
  laughs: "joking",
  curious: "curious",
  joking: "joking",
  grateful: "grateful",
  worried: "worried",
  tired: "tired",
  irritated: "irritated",
  confused: "confused",
  hurried: "hurried",
  elderly: "elderly",
};

/**
 * O'zbekcha inline teglarni Gapiring v2 ning haqiqiy event simvollariga o'giradi:
 * [laugh] (§), [pause] (¦), [breath] (¶), [sigh] (¤).
 * Hissiyot teglari esa matndan tozalanadi (hech qachon ovozli o'qilmaydi!).
 */
export function translateTagsForGapiring(input: string): string {
  return input
    .replace(/\[([^\[\]]{1,32})\]/g, (full, rawInner: string) => {
      const token = rawInner.trim().toLowerCase();
      if (token === "kulib" || token === "kulgi" || token === "laugh" || token === "laughs") {
        return " [laugh] ";
      }
      if (token === "nafas" || token === "breath") {
        return " [breath] ";
      }
      if (
        token === "xo'rsinib" ||
        token === "xo‘rsinib" ||
        token === "xo’rsinib" ||
        token === "sigh"
      ) {
        return " [sigh] ";
      }
      if (/^(?:pauza|pause)(?:\s*:?\s*\d+(?:[.,]\d+)?\s*(?:ms|s|sek)?)?$/.test(token)) {
        return " [pause] ";
      }
      if (
        /^(?:xursand|quvnoq|happy|cheerful|pichirlab|whisper|whispering|jiddiy|serious|sokin|calm|iliq|warm|xafa|sad|hayratda|surprised|hayajonli|excited|jahldor|angry|hamdart|empathetic|qiziquvchan|curious|hazil|joking|minnatdor|grateful|xavotirli|worried|charchagan|tired|asabiy|irritated|hayron|confused|shoshilib|hurried|ishontirib|persuasive|keksa|elderly|oddiy|neutral)$/.test(
          token
        )
      ) {
        return " ";
      }
      return full;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Gapiring v2 ning barcha rollari, ohanglari va ixtiyoriy belgilarini qat'iy
 * tekshirib qaytaradi — ValueError hech qachon chiqmasligi kafolatlanadi!
 */
export function resolveGapiringMarks(
  voice: VoiceInfo,
  emotion: EmotionKey | undefined,
  speed: number,
  naturalPauses = false
): GapiringMarks {
  let role: GapiringMarks["role"] = voice.gapiringRole || "narrator";
  let manner = voice.gapiringManner || (role === "narrator" ? "book" : "neutral");
  let serious = Boolean(voice.gapiringSerious);
  let hesitant = false;
  let pace: "slow" | "fast" | undefined = voice.gapiringPace;

  // 1) Aniq hissiyot tanlangan bo'lsa — eng ifodali Gapiring v2 roli va ohangingiga o'tkazamiz
  const emotionalManner = emotion ? EMOTIONAL_ONLY_MAP[emotion] : undefined;
  if (emotionalManner) {
    role = "emotional";
    manner = emotionalManner;
    serious = false;
    pace = undefined;
  } else if (emotion === "happy") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "cheerful";
    serious = false;
    pace = undefined;
  } else if (emotion === "excited") {
    role = "assistant";
    manner = "cheerful";
    serious = false;
    pace = "fast";
  } else if (emotion === "warm") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "warm";
    serious = false;
    pace = undefined;
  } else if (emotion === "empathetic") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "empathetic";
    serious = false;
    pace = undefined;
  } else if (emotion === "whisper") {
    role = "assistant";
    manner = "soothing";
    serious = false;
    pace = undefined;
  } else if (emotion === "persuasive") {
    role = "operator";
    manner = "persuasive";
    serious = false;
    pace = undefined;
  } else if (emotion === "calm") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "calm";
    serious = false;
    pace = undefined;
  } else if (emotion === "serious") {
    if (role === "narrator" && (manner === "news" || manner === "article")) {
      serious = true;
      pace = undefined;
    } else if (role === "operator" || role === "assistant" || role === "assistant_formal") {
      manner = "serious";
      serious = false;
      pace = undefined;
    } else {
      role = "narrator";
      manner = "news";
      serious = true;
      pace = undefined;
    }
  }

  // 2) Tezlik (faqat serious/hesitant bilan to'qnashmasa va PACE_MANNERS ichida bo'lsa)
  const canPace = (p: "slow" | "fast") => {
    if (role === "narrator") {
      return (p === "slow" && manner === "article") || (p === "fast" && manner === "news");
    }
    if (role === "operator") return PACE_MANNERS_OPERATOR_ASSISTANT.has(manner);
    if (role === "assistant" || role === "assistant_formal") {
      return manner !== "persuasive" && PACE_MANNERS_OPERATOR_ASSISTANT.has(manner);
    }
    return false;
  };

  if (!serious && !pace) {
    if (speed <= 0.88 && canPace("slow")) {
      pace = "slow";
    } else if (speed >= 1.15 && canPace("fast")) {
      pace = "fast";
    }
  }

  // 3) Tabiiy jonli pauzalar (hesitant=True) — faqat assistant + ruxsat etilgan manner + pace yo'q bo'lsa
  if (naturalPauses && !serious && !pace) {
    if (role === "assistant" && HESITANT_MANNERS.has(manner)) {
      hesitant = true;
    } else if (role === "narrator" && manner !== "news" && manner !== "article") {
      role = "assistant";
      manner = "warm";
      hesitant = true;
    }
  }

  // 4) Qat'iy invariant: bir vaqtning o'zida bitta ixtiyoriy belgi
  if (serious && role === "narrator" && (manner === "article" || manner === "news")) {
    pace = undefined;
    hesitant = false;
  } else {
    serious = false;
  }
  if (hesitant) {
    pace = undefined;
  }
  if (pace && !canPace(pace)) {
    pace = undefined;
  }

  return { role, manner, serious, hesitant, pace };
}

function getScriptPath(): string {
  return resolve(process.cwd(), "scripts/gapiring_synth.py");
}

function rejectAllPending(worker: WorkerState, reason: string) {
  for (const [, p] of worker.pending) {
    clearTimeout(p.timer);
    p.reject(new Error(reason));
  }
  worker.pending.clear();
}

export function shutdownGapiringWorker(): void {
  const w = activeWorker;
  activeWorker = null;
  if (!w) return;
  w.closed = true;
  rejectAllPending(w, "Gapiring worker to'xtatildi.");
  try {
    w.rl.close();
  } catch {
    // ignore
  }
  try {
    w.child.kill("SIGTERM");
  } catch {
    // ignore
  }
}

function spawnWorker(pythonBin: string, scriptPath: string): WorkerState {
  const key = `${pythonBin}::${scriptPath}`;
  const child = spawn(pythonBin, [scriptPath, "--worker"], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    env: {
      ...process.env,
      ORT_DISABLE_TELEMETRY: "1",
      HF_HUB_DISABLE_TELEMETRY: "1",
      TOKENIZERS_PARALLELISM: "false",
      GAPIRING_IDLE_SEC: String(DEFAULT_IDLE_SEC),
    },
  });

  const rl = createInterface({ input: child.stdout });
  const pending = new Map<string, PendingRequest>();
  let stderrTail = "";

  let resolveReady!: () => void;
  let rejectReady!: (err: Error) => void;
  const ready = new Promise<void>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });

  const readyTimer = setTimeout(() => {
    rejectReady(new Error("Gapiring worker ishga tushmadi (timeout)."));
    shutdownGapiringWorker();
  }, 30_000);

  const state: WorkerState = {
    child,
    rl,
    key,
    ready,
    pending,
    closed: false,
  };

  child.stderr.on("data", (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString("utf8")).slice(-2000);
  });

  rl.on("line", (line) => {
    const idx = line.indexOf(SENTINEL);
    if (idx === -1) return;
    let parsed: WorkerResponse;
    try {
      parsed = JSON.parse(line.slice(idx + SENTINEL.length)) as WorkerResponse;
    } catch {
      return;
    }
    if (parsed.ready) {
      clearTimeout(readyTimer);
      resolveReady();
      return;
    }
    if (!parsed.id) return;
    const req = pending.get(parsed.id);
    if (!req) return;
    pending.delete(parsed.id);
    clearTimeout(req.timer);
    if (parsed.ok) {
      req.resolve(parsed);
    } else {
      req.reject(new Error(parsed.error || "Gapiring v2 sintez xatosi."));
    }
  });

  const onStop = (code: number | null, signal: NodeJS.Signals | null, spawnErr?: Error) => {
    clearTimeout(readyTimer);
    if (state.closed) return;
    state.closed = true;
    if (activeWorker === state) activeWorker = null;
    try {
      rl.close();
    } catch {
      // ignore
    }
    const detail = spawnErr
      ? spawnErr.message
      : `exit=${code ?? "null"} signal=${signal ?? "null"}${stderrTail ? ` ${stderrTail.trim()}` : ""}`;
    rejectReady(new Error(`Gapiring worker to'xtadi: ${detail}`));
    rejectAllPending(state, `Gapiring worker uzildi: ${detail}`);
  };

  child.once("error", (err) => onStop(null, null, err));
  child.once("exit", (code, signal) => onStop(code, signal));

  activeWorker = state;
  return state;
}

async function sendToWorker(
  pythonBin: string,
  scriptPath: string,
  body: Record<string, unknown>
): Promise<WorkerResponse> {
  const key = `${pythonBin}::${scriptPath}`;
  if (!activeWorker || activeWorker.closed || activeWorker.key !== key) {
    shutdownGapiringWorker();
    spawnWorker(pythonBin, scriptPath);
  }
  const worker = activeWorker!;
  await worker.ready;

  const id = randomUUID();
  return new Promise<WorkerResponse>((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      worker.pending.delete(id);
      shutdownGapiringWorker();
      rejectPromise(new Error("Gapiring v2 so'rov vaqti tugadi (timeout)."));
    }, REQUEST_TIMEOUT_MS);

    worker.pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
    try {
      worker.child.stdin.write(JSON.stringify({ id, ...body }) + "\n");
    } catch (err) {
      clearTimeout(timer);
      worker.pending.delete(id);
      shutdownGapiringWorker();
      rejectPromise(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = queueTail.then(fn, fn);
  queueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Foydalanuvchi Studio ochganda fonda model va m1/f1 ovoz KV holatini oldindan qizdirib qo'yadi.
 * 1-bosishda ham kutish deyarli 0 bo'ladi!
 */
export function warmupGapiringWorker(config: ProviderConfig): Promise<void> {
  if (config.gapiringEnabled === false) return Promise.resolve();
  if (warmingInFlight) return warmingInFlight;

  const pythonBin = config.gapiringPython || "python3";
  const scriptPath = config.gapiringScriptPath || getScriptPath();
  const model = config.gapiringModel || "edge";

  warmingInFlight = enqueue(async () => {
    try {
      await sendToWorker(pythonBin, scriptPath, { cmd: "warm", model });
    } catch {
      // Best-effort warmup — never fail page load
    }
  }).finally(() => {
    warmingInFlight = null;
  });

  return warmingInFlight;
}

export async function synthesizeWithGapiring(
  options: GapiringSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const pythonBin = options.config.gapiringPython || "python3";
  const scriptPath = options.config.gapiringScriptPath || getScriptPath();
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-gapiring-"));
  const outPath = join(dir, "out.wav");

  const speed = options.speed ?? 1.0;
  const marks = resolveGapiringMarks(
    options.voice,
    options.emotion,
    speed,
    Boolean(options.naturalPauses)
  );
  const preparedText = translateTagsForGapiring(options.text);
  if (!preparedText) {
    throw new Error("Gapiring v2 xatosi: matn bo\u2018sh bo\u2018lib qoldi.");
  }

  const normalize =
    options.normalize === false
      ? null
      : options.normalizeStyle === "conversational"
        ? "conversational"
        : "literary";

  const payload = {
    text: preparedText,
    voice: options.voice.providerVoiceId,
    model: options.config.gapiringModel || "edge",
    role: marks.role,
    manner: marks.manner,
    serious: marks.serious,
    hesitant: marks.hesitant,
    pace: marks.pace,
    normalize,
  };

  try {
    await enqueue(async () => {
      try {
        await sendToWorker(pythonBin, scriptPath, { payload, outPath });
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (/uzildi|to'xtadi|EPIPE|ERR_STREAM_DESTROYED/i.test(msg)) {
          await sendToWorker(pythonBin, scriptPath, { payload, outPath });
          return;
        }
        throw firstErr;
      }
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
