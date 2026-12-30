import type {
  ApiKeyItem,
  AudioFormat,
  AuditLogItem,
  GenerationItem,
  MemeListResponse,
  MemeRegion,
  MemeSuggestion,
  NormalizeResult,
  ProviderId,
  ProvidersResponse,
  RuleItem,
  UserProfile,
  VoiceInfo,
} from "./types";

async function req<T>(url: string, init?: RequestInit, timeoutMs = 25_000): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  const canRetry = method === "GET" || url.includes("/warmup");
  const maxAttempts = canRetry ? 2 : 1;

  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        credentials: "include",
        signal: controller.signal,
        headers: {
          ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
          ...(init?.headers ?? {}),
        },
        ...init,
      });

      if (!res.ok) {
        let message = `Xato (${res.status})`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) message = data.error;
        } catch {
          // ignore
        }
        throw new Error(message);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      const isNetwork =
        err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(err));
      if (canRetry && attempt + 1 < maxAttempts && (isNetwork || isAbort)) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      if (isAbort) {
        throw new Error("Server javob berish vaqti tugadi. Qisqaroq matn bilan yoki birozdan keyin qayta urinib ko‘ring.");
      }
      if (isNetwork) {
        throw new Error(
          "Server bilan aloqa uzildi (server uyg‘onayotgan yoki band bo‘lishi mumkin). 2 soniyadan keyin qayta urinib ko‘ring."
        );
      }
      throw err instanceof Error ? err : new Error(String(err));
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Ulanish xatosi.");
}

export const api = {
  authProviders: () => req<{ googleEnabled: boolean; passwordEnabled: boolean }>("/api/auth/providers"),
  me: () => req<{ authenticated: boolean; user: UserProfile }>("/api/auth/me"),
  login: (password: string) =>
    req<{ ok: boolean; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  logout: () => req<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  providers: () => req<ProvidersResponse>("/api/v1/providers"),
  warmup: () => req<{ ok: boolean; warming: boolean }>("/api/v1/warmup", { method: "POST" }),
  voices: () => req<{ voices: VoiceInfo[] }>("/api/v1/voices"),
  cloneVoice: (form: FormData) =>
    req<{ ok: boolean; id: string; name: string }>("/api/v1/voices/clone", {
      method: "POST",
      body: form,
    }),
  deleteVoice: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/voices/${encodeURIComponent(id)}`, { method: "DELETE" }),

  normalize: (text: string, scriptMode: "auto" | "latin" | "cyrillic" = "auto", pauseScale = 1) =>
    req<NormalizeResult>("/api/v1/normalize", {
      method: "POST",
      body: JSON.stringify({ text, scriptMode, pauseScale }),
    }),

  synthesize: (payload: {
    text: string;
    voiceId: string;
    provider: ProviderId;
    model?: string;
    emotion: string;
    speed: number;
    naturalPauses?: boolean;
    normalizeStyle?: "literary" | "conversational";
    stability?: number;
    similarityBoost?: number;
    format: AudioFormat;
    normalizeText: boolean;
    scriptMode: "auto" | "latin" | "cyrillic";
    pauseScale: number;
  }) =>
    req<GenerationItem>(
      "/api/v1/tts",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      120_000
    ),

  dialogue: (payload: {
    lines: Array<{
      speaker?: string;
      voiceId: string;
      text: string;
      emotion?: string;
      pauseAfterMs?: number;
    }>;
    provider: ProviderId;
    model?: string;
    format: AudioFormat;
    speed: number;
  }) =>
    req<GenerationItem>(
      "/api/v1/dialogue",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      150_000
    ),

  history: (search = "") =>
    req<{ items: GenerationItem[] }>(
      `/api/v1/history?limit=60${search ? `&search=${encodeURIComponent(search)}` : ""}`
    ),
  deleteHistory: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/history/${encodeURIComponent(id)}`, { method: "DELETE" }),

  dictionary: () => req<{ rules: RuleItem[] }>("/api/v1/dictionary"),
  addRule: (payload: { pattern: string; replacement: string; caseSensitive?: boolean }) =>
    req<RuleItem>("/api/v1/dictionary", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteRule: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/dictionary/${encodeURIComponent(id)}`, { method: "DELETE" }),

  keys: () => req<{ keys: ApiKeyItem[] }>("/api/v1/keys"),
  createKey: (name: string) =>
    req<{ id: string; name: string; prefix: string; apiKey: string }>("/api/v1/keys", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteKey: (id: string) =>
    req<{ ok: boolean }>(`/api/v1/keys/${encodeURIComponent(id)}`, { method: "DELETE" }),

  audit: () => req<{ logs: AuditLogItem[] }>("/api/v1/audit"),

  memes: (params: { q?: string; region?: MemeRegion; mood?: string; page?: number; limit?: number } = {}) => {
    const sp = new URLSearchParams();
    if (params.q?.trim()) sp.set("q", params.q.trim());
    if (params.region) sp.set("region", params.region);
    if (params.mood) sp.set("mood", params.mood);
    if (params.page && params.page > 1) sp.set("page", String(params.page));
    if (params.limit) sp.set("limit", String(params.limit));
    const qs = sp.toString();
    return req<MemeListResponse>(`/api/v1/memes${qs ? `?${qs}` : ""}`);
  },
  suggestMemes: (text: string, maxMemes = 3, region: MemeRegion = "us") =>
    req<{ suggestions: MemeSuggestion[] }>("/api/v1/memes/suggest", {
      method: "POST",
      body: JSON.stringify({ text, maxMemes, region }),
    }),
  synthesizeWithMemes: (payload: {
    text: string;
    voiceId: string;
    provider: ProviderId;
    emotion: string;
    speed: number;
    format: AudioFormat;
    autoPlace?: boolean;
    maxMemes?: number;
    maxMemeSec?: number;
  }) =>
    req<GenerationItem>(
      "/api/v1/tts/memes",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      150_000
    ),
  buildMemeTimeline: (payload: {
    events: Array<{
      startSec: number;
      type?: "meme" | "speech";
      query?: string;
      text?: string;
      maxDurationSec?: number;
      volumeDb?: number;
    }>;
    totalDurationSec?: number;
    format?: AudioFormat;
    region?: MemeRegion;
  }) =>
    req<GenerationItem & { placed?: Array<{ startSec: number; type: string; title: string; durationMs: number }> }>(
      "/api/v1/memes/timeline",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      150_000
    ),
};

/** Tezkor client-side Kirill -> Lotin (editor tugmasi uchun) */
export function quickCyrToLat(input: string): string {
  const map: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
    и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s", ч: "ch", ш: "sh", ъ: "’",
    ь: "", э: "e", ю: "yu", я: "ya", ў: "o‘", қ: "q", ғ: "g‘", ҳ: "h",
  };
  return Array.from(input)
    .map((ch, i, arr) => {
      const lower = ch.toLowerCase();
      if (lower === "е" && (i === 0 || !/[\u0400-\u04FF]/.test(arr[i - 1]))) {
        return ch === ch.toUpperCase() ? "Ye" : "ye";
      }
      const m = map[lower];
      if (!m) return ch;
      if (ch === ch.toUpperCase() && ch !== lower) {
        return m.charAt(0).toUpperCase() + m.slice(1);
      }
      return m;
    })
    .join("");
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}
