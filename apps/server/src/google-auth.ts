import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { appConfig } from "./config.js";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  isGoogleAuthEnabled,
} from "./auth.js";
import type { DataStore } from "./store.js";

const STATE_COOKIE = "ovz_g_state";
const VERIFIER_COOKIE = "ovz_g_verifier";
const RETURN_COOKIE = "ovz_g_return";

function getBaseUrl(req: Request): string {
  if (process.env.PUBLIC_BASE_URL?.trim()) return appConfig.publicBaseUrl;
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0] || req.protocol || "http";
  return `${proto}://${req.headers.host || `localhost:${appConfig.port}`}`;
}

/** Open-redirect himoyasi: faqat sayt ichidagi /... havolalarga ruxsat */
function sanitizeReturnTo(raw: string | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw.slice(0, 1500);
}

/**
 * Har kim o'z Google akkaunti bilan kirishi uchun Google OAuth 2.0 + PKCE S256.
 * - GOOGLE_ALLOWED_EMAILS bo'sh bo'lsa -> HAMMA Google akkauntlar kira oladi!
 * - Birinchi kirgan yoki ADMIN_EMAIL dagi foydalanuvchi admin bo'ladi.
 */
export function registerGoogleAuthRoutes(app: Express, store: DataStore): void {
  app.get("/api/auth/google", (req: Request, res: Response) => {
    if (!isGoogleAuthEnabled()) {
      res.status(503).send("Google Sign-In sozlanmagan (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).");
      return;
    }

    const base = getBaseUrl(req);
    const redirectUri = `${base}/api/auth/google/callback`;
    const state = randomBytes(20).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const returnTo = sanitizeReturnTo(
      typeof req.query.returnTo === "string" ? req.query.returnTo : "/"
    );

    const cookieOpts = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: appConfig.isProd,
      maxAge: 10 * 60 * 1000,
      path: "/",
    };
    res.cookie(STATE_COOKIE, state, cookieOpts);
    res.cookie(VERIFIER_COOKIE, verifier, cookieOpts);
    res.cookie(RETURN_COOKIE, returnTo, cookieOpts);

    const params = new URLSearchParams({
      client_id: appConfig.google.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    });

    res.redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  });

  app.get("/api/auth/google/callback", async (req: Request, res: Response) => {
    if (!isGoogleAuthEnabled()) {
      res.redirect(302, "/?authError=google_disabled");
      return;
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const expectedState = req.cookies?.[STATE_COOKIE] as string | undefined;
    const verifier = req.cookies?.[VERIFIER_COOKIE] as string | undefined;
    const returnTo = sanitizeReturnTo(req.cookies?.[RETURN_COOKIE] as string | undefined);

    res.clearCookie(STATE_COOKIE, { path: "/" });
    res.clearCookie(VERIFIER_COOKIE, { path: "/" });
    res.clearCookie(RETURN_COOKIE, { path: "/" });

    if (!code || !state || !expectedState || state !== expectedState || !verifier) {
      res.redirect(302, "/?authError=invalid_state");
      return;
    }

    try {
      const redirectUri = `${getBaseUrl(req)}/api/auth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: appConfig.google.clientId,
          client_secret: appConfig.google.clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }),
      });

      if (!tokenRes.ok) {
        res.redirect(302, "/?authError=token_exchange_failed");
        return;
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        res.redirect(302, "/?authError=missing_access_token");
        return;
      }

      const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!infoRes.ok) {
        res.redirect(302, "/?authError=userinfo_failed");
        return;
      }

      const profile = (await infoRes.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };

      if (!profile.sub || !profile.email || profile.email_verified === false) {
        res.redirect(302, "/?authError=email_unverified");
        return;
      }

      const emailLower = profile.email.toLowerCase();
      if (
        appConfig.google.allowedEmails.length > 0 &&
        !appConfig.google.allowedEmails.includes(emailLower)
      ) {
        res.redirect(302, "/?authError=email_not_allowed");
        return;
      }

      const totalUsers = await store.countUsers();
      const isAdmin =
        (appConfig.adminEmail && emailLower === appConfig.adminEmail) || totalUsers === 0;

      const user = await store.upsertGoogleUser({
        id: `usr_${randomUUID().slice(0, 12)}`,
        googleSub: profile.sub,
        email: emailLower,
        name: (profile.name || emailLower.split("@")[0]).slice(0, 80),
        picture: profile.picture,
        defaultRole: isAdmin ? "admin" : "user",
      });

      const sessionToken = createSessionToken({
        userId: user.id,
        username: user.email,
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: user.role,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: appConfig.isProd,
        maxAge: 1000 * 60 * 60 * 24 * 14,
        path: "/",
      });

      await store.addAuditLog({
        id: randomUUID(),
        userId: user.id,
        source: "oauth",
        action: "google_login",
        detail: `${user.email} (${user.role}) kirdi`,
        actor: `google:${user.email}`,
        createdAt: new Date().toISOString(),
      });

      res.redirect(302, returnTo);
    } catch {
      res.redirect(302, "/?authError=google_error");
    }
  });
}
