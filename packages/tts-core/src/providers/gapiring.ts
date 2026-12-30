import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface, type Interface } from "node:readline";
import { Client } from "@gradio/client";
import { DRAMA_EMOTIONS, normalizeUzbekText, type EmotionKey } from "@ovozlab/uzbek-nlp";
import type { ProviderConfig, VoiceInfo } from "../types.js";

const SENTINEL = "OVOZLAB_JSON:";
const DEFAULT_IDLE_SEC = Math.max(30, Number(process.env.GAPIRING_IDLE_SEC || 300));
const REQUEST_TIMEOUT_MS = 180_000;
const REMOTE_TIMEOUT_MS = 90_000;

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
  pauseSec: number;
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
let cachedGradioClient: { url: string; client: Client } | null = null;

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

const EMOTIONAL_ONLY_MAP: Partial<Record<EmotionKey, { manner: string; pauseSec?: number }>> = {
  sad: { manner: "upset", pauseSec: 0.22 },
  angry: { manner: "angry", pauseSec: 0.12 },
  surprised: { manner: "curious", pauseSec: 0.15 },
  laughs: { manner: "joking", pauseSec: 0.1 },
  curious: { manner: "curious", pauseSec: 0.14 },
  joking: { manner: "joking", pauseSec: 0.1 },
  grateful: { manner: "grateful", pauseSec: 0.15 },
  worried: { manner: "worried", pauseSec: 0.2 },
  tired: { manner: "tired", pauseSec: 0.24 },
  irritated: { manner: "irritated", pauseSec: 0.12 },
  confused: { manner: "confused", pauseSec: 0.18 },
  hurried: { manner: "hurried", pauseSec: 0.08 },
  elderly: { manner: "elderly", pauseSec: 0.24 },
  sceptical: { manner: "sceptical", pauseSec: 0.2 },
  // === Drama & Kino (mimi_decoder o'zi ~0.4s pauza qo'shadi, shuning uchun ortiqcha 0.6s jimlik bermaymiz!) ===
  suspense: { manner: "worried", pauseSec: 0.3 },
  heartbroken: { manner: "upset", pauseSec: 0.32 },
  fearful: { manner: "worried", pauseSec: 0.2 },
};

const KNOWN_STRIP_TAGS =
  /^(?:drama|dramatik|dramalik|dramatic|kino|cinema|teatr|suspense|sirli|tarang|tense|triller|heartbroken|tragik|tragediya|yurakdan|heroic|qahramon|qahramonona|epik|epic|treyler|monologue|monolog|romantic|romantik|storyteller|hikoya|hikoyachi|ertak|tale|fearful|qo['‘’]rquv|qo['‘’]rqinchli|vahima|scared|sceptical|skeptical|shubhali|kinoya|xursand|quvnoq|happy|cheerful|pichirlab|whisper|whispering|jiddiy|serious|sokin|calm|iliq|warm|xafa|sad|hayratda|surprised|hayajonli|excited|jahldor|angry|hamdart|empathetic|qiziquvchan|curious|hazil|joking|minnatdor|grateful|xavotirli|worried|charchagan|tired|asabiy|irritated|hayron|confused|shoshilib|hurried|ishontirib|persuasive|keksa|elderly|oddiy|neutral)$/;

/**
 * O'zbekcha inline teglarni Gapiring v2 ning haqiqiy event simvollariga o'giradi:
 * [laugh] (§), [pause] (¦), [breath] (¶), [sigh] (¤).
 * Drama rejimida nuqtalash (... / —) atrofida tabiiy teatr pauza/nafas qo'shadi!
 */
export function translateTagsForGapiring(input: string, emotion?: EmotionKey): string {
  let out = input.replace(/\[([^\[\]]{1,32})\]/g, (full, rawInner: string) => {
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
    if (KNOWN_STRIP_TAGS.test(token)) {
      return " ";
    }
    return full;
  });

  // Drama rejimida faqat toza pauza ritmidan (pauseSec) foydalanamiz!
  // Avto [breath]/[sigh]/[pause] simvollari Gapiring'da qo'shimcha "taq-taq" va g'alati nafas tovushini chiqarardi.
  if (emotion && DRAMA_EMOTIONS.has(emotion)) {
    out = out.replace(/\.{3}|…/g, ". ");
  }

  return out.replace(/\s+/g, " ").trim();
}

const GAPIRING_NATIVE_TAGS: Array<[string, string]> = [
  ["[laugh]", "zqtagaqz"],
  ["[breath]", "zqtagbqz"],
  ["[sigh]", "zqtagcqz"],
  ["[pause]", "zqtagdqz"],
];

/**
 * Gapiring v2 ning `verbalize()` funksiyasi `€`, `°`, `\`, `09:05` kabi belgida
 * ValueError berib butun gapni raqamligicha qoldirib yuboradi!
 * Shu sababli har bir matnni avval o'zimizning @ovozlab/uzbek-nlp normalizatorimizdan
 * o'tkazamiz (inglizcha brend so'zlari Google Lens / iPhone / IELTS saqlanadi),
 * so'ng Gapiring native teglarini qaytaramiz va xavfli belgilarni tozalaymiz.
 */
export function prepareTextForGapiring(
  input: string,
  emotion?: EmotionKey,
  normalize = true
): string {
  const tagged = translateTagsForGapiring(input, emotion);
  if (!tagged) return "";

  let out = tagged;
  if (normalize) {
    for (const [tag, key] of GAPIRING_NATIVE_TAGS) {
      out = out.split(tag).join(` ${key} `);
    }
    out = normalizeUzbekText(out, {
      apostropheProfile: "ascii",
      scriptMode: "auto",
      expandNumbers: true,
      expandAbbreviations: true,
      stripUrls: true,
    });
    for (const [tag, key] of GAPIRING_NATIVE_TAGS) {
      out = out.replace(new RegExp(key, "gi"), tag);
    }
  }

  // Gapiring modelida hech qanday raqam yoki tasodifiy simvol qolmasligi uchun so'nggi himoya:
  out = out
    .replace(/\\/g, "")
    .replace(/;/g, ", ")
    .replace(/[^\w\s'\-.,!?:…()\[\]]+/g, " ")
    .replace(/_/g, " ")
    .replace(/\s+([.,!?:…])/g, "$1")
    .replace(/([,;:])(?=[A-Za-z])/g, "$1 ")
    .replace(/,\s*([.!?…])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .trim();

  return out;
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
  // mimi_decoder o'zi gap oxirida ~0.35–0.5s tabiiy pauza qo'yadi; 0.08s = ravon, uzilishsiz!
  let pauseSec = 0.08;

  // === Aniq hissiyot / drama rejimi ===
  // MUHIM: Jonli test natijasi — m_tale/f_tale (narrator/tale) va m_book (narrator/book)
  // ovoz kimligini 100% saqlagan holda eng tiniq va kinoteatr darajasidagi drama beradi!
  const emotionalCfg = emotion ? EMOTIONAL_ONLY_MAP[emotion] : undefined;
  if (emotion === "drama" || emotion === "storyteller") {
    role = "narrator";
    manner = "tale";
    pauseSec = emotion === "drama" ? 0.24 : 0.2;
    serious = false;
    pace = undefined;
  } else if (emotion === "monologue") {
    role = "narrator";
    manner = "book";
    pauseSec = 0.32;
    serious = false;
    pace = undefined;
  } else if (emotionalCfg) {
    role = "emotional";
    manner = emotionalCfg.manner;
    pauseSec = emotionalCfg.pauseSec ?? 0.16;
    serious = false;
    pace = undefined;
  } else if (emotion === "heroic") {
    role = "operator";
    manner = "persuasive";
    pace = "slow";
    pauseSec = 0.22;
    serious = false;
  } else if (emotion === "romantic") {
    role = "assistant";
    manner = "soothing";
    pauseSec = 0.22;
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
    pauseSec = 0.08;
  } else if (emotion === "warm") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "warm";
    pauseSec = 0.12;
    serious = false;
    pace = undefined;
  } else if (emotion === "empathetic") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "empathetic";
    pauseSec = 0.16;
    serious = false;
    pace = undefined;
  } else if (emotion === "whisper") {
    role = "assistant";
    manner = "soothing";
    pauseSec = 0.18;
    serious = false;
    pace = undefined;
  } else if (emotion === "persuasive") {
    role = "operator";
    manner = "persuasive";
    pauseSec = 0.14;
    serious = false;
    pace = undefined;
  } else if (emotion === "calm") {
    role = role === "operator" ? "operator" : "assistant";
    manner = "calm";
    pauseSec = 0.16;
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

  return { role, manner, serious, hesitant, pace, pauseSec };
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

function isGradioSpaceUrl(url: string): boolean {
  return /\.(hf\.space|gradio\.live)(?:\/|$)/i.test(url.trim());
}

async function getGradioClient(url: string, hfToken?: string): Promise<Client> {
  const cleanUrl = url.replace(/\/+$/, "");
  if (cachedGradioClient && cachedGradioClient.url === cleanUrl) {
    return cachedGradioClient.client;
  }
  const client = await Client.connect(cleanUrl, {
    hf_token: hfToken ? (`hf_${hfToken.replace(/^hf_/, "")}` as `hf_${string}`) : undefined,
  });
  cachedGradioClient = { url: cleanUrl, client };
  return client;
}

async function synthesizeViaGradioSpace(
  url: string,
  secret: string | undefined,
  hfToken: string | undefined,
  payload: Record<string, unknown>
): Promise<{ buffer: Buffer; ext: string }> {
  let client: Client;
  try {
    client = await getGradioClient(url, hfToken);
  } catch {
    cachedGradioClient = null;
    client = await getGradioClient(url, hfToken);
  }

  let result;
  try {
    result = await client.predict("/gapiring_synth", [
      JSON.stringify(payload),
      secret || "",
    ]);
  } catch (err) {
    cachedGradioClient = null;
    throw err;
  }

  const data = Array.isArray(result.data) ? result.data : [result.data];
  const fileOutput = data[0] as { url?: string; path?: string } | string | undefined;
  const audioUrl =
    typeof fileOutput === "string"
      ? fileOutput
      : fileOutput && typeof fileOutput === "object"
        ? fileOutput.url
        : undefined;

  if (!audioUrl) {
    const errRaw = typeof data[1] === "string" ? data[1] : "HF Space Gapiring audio qaytarmadi.";
    throw new Error(errRaw);
  }

  const headers: Record<string, string> = {};
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
  try {
    const res = await fetch(audioUrl, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HF Gapiring audio HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 100) throw new Error("HF Gapiring bo\u2018sh audio qaytardi.");
    return { buffer, ext: "wav" };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeViaRemoteWorker(
  url: string,
  secret: string | undefined,
  hfToken: string | undefined,
  payload: Record<string, unknown>
): Promise<{ buffer: Buffer; ext: string }> {
  if (isGradioSpaceUrl(url)) {
    return synthesizeViaGradioSpace(url, secret, hfToken, payload);
  }
  const endpoint = `${url.replace(/\/+$/, "")}/synthesize`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Remote worker HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    const arr = await res.arrayBuffer();
    const buffer = Buffer.from(arr);
    if (buffer.length < 100) {
      throw new Error("Remote Gapiring worker bo\u2018sh audio qaytardi.");
    }
    return { buffer, ext: "wav" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Remote tezkor Gapiring worker (HF Space Gradio CPU yoki FastAPI Docker) bo'lsa uni qizdiradi,
 * aks holda lokal Python worker + m1/f1 ovoz KV holatini oldindan qizdirib qo'yadi.
 */
export function warmupGapiringWorker(config: ProviderConfig): Promise<void> {
  if (config.gapiringEnabled === false) return Promise.resolve();
  if (warmingInFlight) return warmingInFlight;

  const remoteUrl = config.gapiringWorkerUrl?.trim();
  if (remoteUrl) {
    if (isGradioSpaceUrl(remoteUrl)) {
      warmingInFlight = getGradioClient(remoteUrl, config.hfToken)
        .then((client) =>
          client.predict("/gapiring_warm", [
            config.gapiringWorkerSecret || config.hfSpaceApiSecret || "",
          ])
        )
        .then(() => undefined)
        .catch(() => {
          cachedGradioClient = null;
        })
        .finally(() => {
          warmingInFlight = null;
        });
      return warmingInFlight;
    }
    warmingInFlight = fetch(`${remoteUrl.replace(/\/+$/, "")}/warm`, {
      method: "POST",
      headers: config.gapiringWorkerSecret
        ? { Authorization: `Bearer ${config.gapiringWorkerSecret}` }
        : undefined,
    })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        warmingInFlight = null;
      });
    return warmingInFlight;
  }

  const pythonBin = config.gapiringPython || "python3";
  const scriptPath = config.gapiringScriptPath || getScriptPath();
  const model = config.gapiringModel || "edge";

  warmingInFlight = enqueue(async () => {
    try {
      await sendToWorker(pythonBin, scriptPath, { cmd: "warm", model });
    } catch {
      // Best-effort warmup
    }
  }).finally(() => {
    warmingInFlight = null;
  });

  return warmingInFlight;
}

export async function synthesizeWithGapiring(
  options: GapiringSynthesizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const speed = options.speed ?? 1.0;
  const marks = resolveGapiringMarks(
    options.voice,
    options.emotion,
    speed,
    Boolean(options.naturalPauses)
  );
  const preparedText = prepareTextForGapiring(
    options.text,
    options.emotion,
    options.normalize !== false
  );
  if (!preparedText) {
    throw new Error("Gapiring v2 xatosi: matn bo\u2018sh bo\u2018lib qoldi.");
  }

  const normalize =
    options.normalize === false
      ? null
      : options.normalizeStyle === "conversational"
        ? "conversational"
        : "literary";

  const remoteUrl = options.config.gapiringWorkerUrl?.trim();
  // Remote HF Space'da 24 qatlamli "large" int8 judayam tiniq va ~1.7s da ishlaydi (0 GPU kvota!).
  // Lokal Render Free (512 MB RAM) esa xavfsiz "edge" int8 da qoladi.
  const remoteModel =
    process.env.GAPIRING_REMOTE_MODEL?.trim() === "edge"
      ? "edge"
      : remoteUrl && isGradioSpaceUrl(remoteUrl)
        ? "large"
        : options.config.gapiringModel || "edge";

  const payload = {
    text: preparedText,
    voice: options.voice.providerVoiceId,
    model: remoteUrl ? remoteModel : options.config.gapiringModel || "edge",
    role: marks.role,
    manner: marks.manner,
    serious: marks.serious,
    hesitant: marks.hesitant,
    pace: marks.pace,
    pauseSec: marks.pauseSec,
    normalize,
  };

  // === Tezkor masofaviy worker (HF Space Gradio CPU yoki FastAPI Docker) ===
  if (remoteUrl) {
    try {
      return await synthesizeViaRemoteWorker(
        remoteUrl,
        options.config.gapiringWorkerSecret || options.config.hfSpaceApiSecret,
        options.config.hfToken,
        payload
      );
    } catch (remoteErr) {
      if (options.config.gapiringRemoteFallback === false) {
        const msg = remoteErr instanceof Error ? remoteErr.message : String(remoteErr);
        throw new Error(`Gapiring remote worker xatosi: ${msg}`);
      }
      // Remote uxlab qolgan yoki uzilgan bo'lsa — lokal CPU worker'ga xavfsiz o'tamiz!
    }
  }

  const pythonBin = options.config.gapiringPython || "python3";
  const scriptPath = options.config.gapiringScriptPath || getScriptPath();
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-gapiring-"));
  const outPath = join(dir, "out.wav");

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
