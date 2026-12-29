import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface, type Interface } from "node:readline";
import type { EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

const SENTINEL = "OVOZLAB_JSON:";
const DEFAULT_IDLE_SEC = Math.max(30, Number(process.env.GAPIRING_IDLE_SEC || 240));
const REQUEST_TIMEOUT_MS = 180_000;

export interface GapiringSynthesizeOptions {
  text: string;
  voice: VoiceInfo;
  emotion?: EmotionKey;
  speed?: number;
  config: ProviderConfig;
  normalize?: boolean;
}

interface WorkerResponse {
  id?: string;
  ready?: boolean;
  ok?: boolean;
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

async function runOnWorker(
  pythonBin: string,
  scriptPath: string,
  payload: Record<string, unknown>,
  outPath: string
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
      worker.child.stdin.write(JSON.stringify({ id, payload, outPath }) + "\n");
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

export async function synthesizeWithGapiring(
  options: GapiringSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const pythonBin = options.config.gapiringPython || "python3";
  const scriptPath = options.config.gapiringScriptPath || getScriptPath();
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-gapiring-"));
  const outPath = join(dir, "out.wav");

  const speed = options.speed ?? 1.0;
  const marks = resolveGapiringMarks(options.voice, options.emotion, speed);
  const payload = {
    text: options.text,
    voice: options.voice.providerVoiceId,
    model: options.config.gapiringModel || "edge",
    role: marks.role,
    manner: marks.manner,
    serious: marks.serious,
    pace: marks.pace,
    normalize: options.normalize === false ? null : "literary",
  };

  try {
    await enqueue(async () => {
      try {
        await runOnWorker(pythonBin, scriptPath, payload, outPath);
      } catch (firstErr) {
        // Agar worker idle-timeout yoki kutilmagan uzilish sabab o'chgan bo'lsa, bir marta qayta urinamiz
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (/uzildi|to'xtadi|EPIPE|ERR_STREAM_DESTROYED/i.test(msg)) {
          await runOnWorker(pythonBin, scriptPath, payload, outPath);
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
