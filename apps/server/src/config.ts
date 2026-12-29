import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import dotenv from "dotenv";
import type { ProviderConfig, ProviderId } from "@ovozlab/tts-core";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });
dotenv.config({ path: resolve(process.cwd(), ".env") });

const isProd = process.env.NODE_ENV === "production";

function parseProviderId(raw?: string): ProviderId {
  if (raw === "gapiring" || raw === "hf_space" || raw === "elevenlabs" || raw === "auto") {
    return raw;
  }
  return "gapiring";
}

function parseGapiringModel(raw?: string): "edge" | "large" | "nano" {
  if (raw === "large" || raw === "nano" || raw === "edge") return raw;
  return "edge";
}

const sessionSecret =
  process.env.SESSION_SECRET?.trim() && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : randomBytes(32).toString("hex");

export const appConfig = {
  isProd,
  port: Number(process.env.PORT || 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`)
    .trim()
    .replace(/\/+$/, ""),
  adminUsername: (process.env.ADMIN_USERNAME || "admin").trim(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProd ? "" : "ovozlab123"),
  adminEmail: (process.env.ADMIN_EMAIL || "").trim().toLowerCase(),
  google: {
    clientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
    allowedEmails: (process.env.GOOGLE_ALLOWED_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  },
  sessionSecret,
  databaseUrl: process.env.DATABASE_URL?.trim() || "",
  storageDir: resolve(process.env.STORAGE_DIR || resolve(process.cwd(), "../../storage")),
  audioTtlDays: Math.max(0, Number(process.env.AUDIO_TTL_DAYS || 30)),
  r2: {
    endpoint: process.env.R2_ENDPOINT?.trim() || "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID?.trim() || "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY?.trim() || "",
    bucket: process.env.R2_BUCKET?.trim() || "",
    publicBaseUrl: (process.env.R2_PUBLIC_BASE_URL?.trim() || "").replace(/\/+$/, ""),
  },
  provider: {
    defaultProvider: parseProviderId(process.env.DEFAULT_PROVIDER),
    gapiringEnabled: process.env.ENABLE_GAPIRING !== "false",
    gapiringPython: process.env.GAPIRING_PYTHON?.trim() || "python3",
    gapiringModel: parseGapiringModel(process.env.GAPIRING_MODEL),
    gapiringScriptPath:
      process.env.GAPIRING_SCRIPT_PATH?.trim() || resolve(process.cwd(), "scripts/gapiring_synth.py"),
    gapiringWorkerUrl: process.env.GAPIRING_WORKER_URL?.trim() || undefined,
    gapiringWorkerSecret: process.env.GAPIRING_WORKER_SECRET?.trim() || undefined,
    gapiringRemoteFallback: process.env.GAPIRING_REMOTE_FALLBACK !== "false",
    hfSpaceUrl: process.env.HF_SPACE_URL?.trim() || undefined,
    hfToken: process.env.HF_TOKEN?.trim() || undefined,
    hfSpaceApiSecret: process.env.HF_SPACE_API_SECRET?.trim() || undefined,
    elevenLabsApiKey: process.env.ELEVENLABS_API_KEY?.trim() || undefined,
    ffmpegPath: process.env.FFMPEG_PATH?.trim() || "ffmpeg",
  } satisfies ProviderConfig,
};

if (isProd && !appConfig.adminPassword) {
  console.warn(
    "[OvozLab] OGOHLANTIRISH: Production'da ADMIN_PASSWORD o'rnatilmagan! Render Environment'ga qo'shing."
  );
}
if (!process.env.SESSION_SECRET) {
  console.warn(
    "[OvozLab] SESSION_SECRET berilmagan — vaqtinchalik random secret yaratildi (redeploy'da sessionlar tugaydi)."
  );
}
