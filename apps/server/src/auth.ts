import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { appConfig } from "./config.js";
import type { DataStore } from "./store.js";

export const SESSION_COOKIE_NAME = "ovozlab_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 kun

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(value: string): string {
  return createHmac("sha256", appConfig.sessionSecret).update(value).digest("base64url");
}

export function verifyAdminPassword(candidate: string): boolean {
  if (!appConfig.adminPassword || !candidate) return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(appConfig.adminPassword, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + SESSION_TTL_MS }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${hmac(payload)}`;
}

export function verifySessionToken(token: string | undefined): { username: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = hmac(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      u?: string;
      exp?: number;
    };
    if (!parsed.u || !parsed.exp || parsed.exp < Date.now()) return null;
    return { username: parsed.u };
  } catch {
    return null;
  }
}

/** Audio havolalarni ChatGPT/brauzerda session cookie'siz xavfsiz ochish uchun HMAC token */
export function signAudioToken(id: string): string {
  return createHmac("sha256", appConfig.sessionSecret).update(`audio:${id}`).digest("base64url").slice(0, 24);
}

export function verifyAudioToken(id: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = signAudioToken(id);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function generateApiKey(): { raw: string; prefix: string; hash: string } {
  const secret = randomBytes(24).toString("base64url");
  const raw = `ovz_live_${secret}`;
  return { raw, prefix: `${raw.slice(0, 14)}...`, hash: sha256(raw) };
}

export interface AuthContext {
  kind: "session" | "api_key" | "oauth";
  actor: string;
}

export async function resolveAuth(req: Request, store: DataStore): Promise<AuthContext | null> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const hash = sha256(token);
      if (token.startsWith("ovz_live_")) {
        const key = await store.findApiKeyByHash(hash);
        if (key) {
          store.touchApiKey(key.id).catch(() => undefined);
          return { kind: "api_key", actor: `api:${key.name}` };
        }
      } else {
        const oauth = await store.findOAuthTokenByHash(hash);
        if (oauth && new Date(oauth.expiresAt).getTime() > Date.now()) {
          return { kind: "oauth", actor: `oauth:${oauth.clientId}` };
        }
      }
    }
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = verifySessionToken(cookieToken);
  if (session) {
    return { kind: "session", actor: `admin:${session.username}` };
  }

  return null;
}

export function requireAuth(store: DataStore) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const auth = await resolveAuth(req, store);
    if (!auth) {
      res.status(401).json({ error: "Avtorizatsiya talab qilinadi. Iltimos kiring yoki Bearer kalit yuboring." });
      return;
    }
    (req as Request & { auth?: AuthContext }).auth = auth;
    next();
  };
}

export function requireAdminSession() {
  return (req: Request, res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = verifySessionToken(cookieToken);
    if (!session) {
      res.status(401).json({ error: "Admin sessiya talab qilinadi." });
      return;
    }
    (req as Request & { auth?: AuthContext }).auth = {
      kind: "session",
      actor: `admin:${session.username}`,
    };
    next();
  };
}

// Login brute-force himoyasi (sodda in-memory sliding window)
const loginAttempts = new Map<string, number[]>();
export function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const list = (loginAttempts.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= 12) return false;
  list.push(now);
  loginAttempts.set(ip, list);
  return true;
}
