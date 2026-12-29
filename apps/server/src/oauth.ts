import { createHash, randomBytes } from "node:crypto";
import type { Express, Request, Response } from "express";
import { appConfig } from "./config.js";
import {
  ADMIN_USER_ID,
  SESSION_COOKIE_NAME,
  isGoogleAuthEnabled,
  isPasswordAuthEnabled,
  sha256,
  verifyAdminPassword,
  verifySessionToken,
} from "./auth.js";
import type { DataStore } from "./store.js";

function getBaseUrl(req: Request): string {
  if (process.env.PUBLIC_BASE_URL?.trim()) return appConfig.publicBaseUrl;
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0] || req.protocol || "http";
  const host = req.headers.host || `localhost:${appConfig.port}`;
  return `${proto}://${host}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function renderConsentPage(params: {
  clientName: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  resource: string;
  loggedInLabel?: string;
  googleLoginUrl?: string;
  allowPassword: boolean;
  error?: string;
}): string {
  const errHtml = params.error
    ? `<div style="background:#3b1318;border:1px solid #ef4444;color:#fecaca;padding:10px 12px;border-radius:10px;margin-bottom:14px;font-size:14px;">${escapeHtml(params.error)}</div>`
    : "";

  const hiddenFields = `
    <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}"/>
    <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}"/>
    <input type="hidden" name="state" value="${escapeHtml(params.state)}"/>
    <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}"/>
    <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}"/>
    <input type="hidden" name="scope" value="${escapeHtml(params.scope)}"/>
    <input type="hidden" name="resource" value="${escapeHtml(params.resource)}"/>
  `;

  let bodyHtml = "";
  if (params.loggedInLabel) {
    bodyHtml = `
      <div style="background:rgba(20,184,166,.12);border:1px solid rgba(20,184,166,.35);color:#ccfbf1;padding:10px 12px;border-radius:10px;margin-bottom:16px;font-size:13px;">
        Kirilgan akkaunt: <strong>${escapeHtml(params.loggedInLabel)}</strong>
      </div>
      <form method="POST" action="/oauth/authorize">
        ${hiddenFields}
        <input type="hidden" name="use_session" value="1"/>
        <button type="submit">Ruxsat berish va ChatGPT’ga ulash</button>
      </form>
    `;
  } else {
    const googleBtn = params.googleLoginUrl
      ? `<a href="${escapeHtml(params.googleLoginUrl)}" style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%;box-sizing:border-box;padding:12px;border-radius:10px;background:#fff;color:#111827;font-weight:600;font-size:15px;text-decoration:none;margin-bottom:14px;">Google bilan kirish va ulash</a>`
      : "";
    const pwForm = params.allowPassword
      ? `<form method="POST" action="/oauth/authorize">
          ${hiddenFields}
          <label for="pw">Admin parol</label>
          <input id="pw" name="password" type="password" required placeholder="OvozLab parolingizni kiriting"/>
          <button type="submit">Parol bilan ruxsat berish</button>
        </form>`
      : "";
    bodyHtml = googleBtn + pwForm;
  }

  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>OvozLab — ChatGPT MCP Ruxsat</title>
<style>
  body { margin:0; font-family:Inter,system-ui,sans-serif; background:#0B0B0C; color:#F4F4F5; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:16px; }
  .card { width:100%; max-width:400px; background:#111113; border:1px solid rgba(255,255,255,.08); border-radius:12px; padding:28px; }
  .badge { display:inline-block; border:1px solid rgba(255,255,255,.1); background:#18181B; color:#A1A1AA; font-family:monospace; font-size:11px; letter-spacing:.08em; text-transform:uppercase; padding:4px 8px; border-radius:6px; margin-bottom:14px; }
  h1 { margin:0 0 8px; font-size:21px; letter-spacing:-0.025em; }
  p { margin:0 0 20px; color:#A1A1AA; font-size:13.5px; line-height:1.55; }
  label { display:block; font-size:12px; color:#A1A1AA; margin-bottom:6px; }
  input[type=password] { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid rgba(255,255,255,.1); background:#0B0B0C; color:#fff; font-size:14px; margin-bottom:14px; }
  button { width:100%; padding:11px; border-radius:8px; border:0; background:#F4F4F5; color:#09090B; font-weight:600; font-size:13.5px; cursor:pointer; }
  .meta { margin-top:16px; font-family:monospace; font-size:11px; color:#52525B; word-break:break-all; }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">OvozLab MCP • OAuth 2.1</div>
    <h1>Ulashga ruxsat berasizmi?</h1>
    <p><strong>${escapeHtml(params.clientName)}</strong> sizning OvozLab akkauntingizga (o‘zbekcha ovoz yaratish, ovozlar ro‘yxati va lug‘at) ulanmoqchi.</p>
    ${errHtml}
    ${bodyHtml}
    <div class="meta">Redirect: ${escapeHtml(params.redirectUri)}</div>
  </div>
</body>
</html>`;
}

export function registerOAuthRoutes(app: Express, store: DataStore): void {
  app.get("/.well-known/oauth-protected-resource", (req: Request, res: Response) => {
    const base = getBaseUrl(req);
    res.json({
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["tts:write", "tts:read"],
    });
  });

  app.get("/.well-known/oauth-protected-resource/mcp", (req: Request, res: Response) => {
    const base = getBaseUrl(req);
    res.json({
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["tts:write", "tts:read"],
    });
  });

  app.get("/.well-known/oauth-authorization-server", (req: Request, res: Response) => {
    const base = getBaseUrl(req);
    res.json({
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
      scopes_supported: ["tts:write", "tts:read"],
    });
  });

  app.post("/oauth/register", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      client_name?: string;
      redirect_uris?: string[];
    };
    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((u) => typeof u === "string" && isAllowedRedirectUri(u))
      : [];

    if (redirectUris.length === 0) {
      res.status(400).json({
        error: "invalid_redirect_uri",
        error_description: "Kamida bitta HTTPS/localhost redirect_uri kerak.",
      });
      return;
    }

    const clientId = `ovz_client_${randomBytes(12).toString("hex")}`;
    const clientName = (body.client_name || "ChatGPT MCP Client").slice(0, 80);
    await store.saveOAuthClient({
      clientId,
      clientName,
      redirectUris,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    });
  });

  app.get("/oauth/authorize", async (req: Request, res: Response) => {
    const clientId = String(req.query.client_id || "");
    const redirectUri = String(req.query.redirect_uri || "");
    const state = String(req.query.state || "");
    const codeChallenge = String(req.query.code_challenge || "");
    const codeChallengeMethod = String(req.query.code_challenge_method || "S256");
    const scope = String(req.query.scope || "tts:write tts:read");
    const resource = String(req.query.resource || "");

    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      res.status(400).send("Noto'g'ri redirect_uri.");
      return;
    }
    if (codeChallengeMethod !== "S256" || !codeChallenge) {
      res.status(400).send("PKCE S256 talab qilinadi.");
      return;
    }

    const client = clientId ? await store.getOAuthClient(clientId) : null;
    if (client && !client.redirectUris.includes(redirectUri)) {
      res.status(400).send("redirect_uri ro'yxatdan o'tmagan.");
      return;
    }

    const session = verifySessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    const returnTo = `/oauth/authorize?${new URLSearchParams(
      req.query as Record<string, string>
    ).toString()}`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(
      renderConsentPage({
        clientName: client?.clientName || clientId || "ChatGPT MCP",
        clientId: clientId || "cimd_client",
        redirectUri,
        state,
        codeChallenge,
        codeChallengeMethod,
        scope,
        resource,
        loggedInLabel: session ? session.email || session.username : undefined,
        googleLoginUrl: isGoogleAuthEnabled()
          ? `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`
          : undefined,
        allowPassword: isPasswordAuthEnabled(),
      })
    );
  });

  app.post("/oauth/authorize", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, string>;
    const clientId = body.client_id || "cimd_client";
    const redirectUri = body.redirect_uri || "";
    const state = body.state || "";
    const codeChallenge = body.code_challenge || "";
    const codeChallengeMethod = body.code_challenge_method || "S256";
    const scope = body.scope || "tts:write tts:read";
    const resource = body.resource || "";

    if (!isAllowedRedirectUri(redirectUri) || !codeChallenge || codeChallengeMethod !== "S256") {
      res.status(400).send("Noto'g'ri OAuth so'rovi.");
      return;
    }

    const client = await store.getOAuthClient(clientId);
    if (client && !client.redirectUris.includes(redirectUri)) {
      res.status(400).send("redirect_uri mos kelmadi.");
      return;
    }

    const session = verifySessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    let userId: string;
    let actor: string;

    if (body.use_session === "1" && session) {
      userId = session.userId;
      actor = session.email ? `google:${session.email}` : `admin:${session.username}`;
    } else if (verifyAdminPassword(body.password || "")) {
      userId = ADMIN_USER_ID;
      actor = `admin:${appConfig.adminUsername}`;
    } else {
      res.status(401).setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(
        renderConsentPage({
          clientName: client?.clientName || clientId,
          clientId,
          redirectUri,
          state,
          codeChallenge,
          codeChallengeMethod,
          scope,
          resource,
          googleLoginUrl: isGoogleAuthEnabled() ? `/api/auth/google` : undefined,
          allowPassword: isPasswordAuthEnabled(),
          error: "Avtorizatsiya amalga oshmadi. Google bilan kiring yoki to‘g‘ri parol kiriting.",
        })
      );
      return;
    }

    const rawCode = randomBytes(24).toString("base64url");
    await store.saveOAuthCode({
      codeHash: sha256(rawCode),
      userId,
      clientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      scope,
      resource: resource || undefined,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });

    await store.addAuditLog({
      id: randomBytes(8).toString("hex"),
      userId,
      source: "oauth",
      action: "oauth_authorize",
      detail: `${client?.clientName || clientId} ulandi`,
      actor,
      createdAt: new Date().toISOString(),
    });

    const target = new URL(redirectUri);
    target.searchParams.set("code", rawCode);
    if (state) target.searchParams.set("state", state);
    res.redirect(302, target.toString());
  });

  app.post("/oauth/token", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, string>;
    const grantType = body.grant_type;

    if (grantType === "authorization_code") {
      const code = body.code || "";
      const redirectUri = body.redirect_uri || "";
      const codeVerifier = body.code_verifier || "";
      if (!code || !codeVerifier) {
        res.status(400).json({ error: "invalid_request" });
        return;
      }

      const rec = await store.consumeOAuthCode(sha256(code));
      if (!rec || new Date(rec.expiresAt).getTime() < Date.now()) {
        res.status(400).json({ error: "invalid_grant", error_description: "Kod yaroqsiz yoki muddati tugagan." });
        return;
      }
      if (redirectUri && rec.redirectUri !== redirectUri) {
        res.status(400).json({ error: "invalid_grant", error_description: "redirect_uri mos emas." });
        return;
      }

      const computedChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
      if (computedChallenge !== rec.codeChallenge) {
        res.status(400).json({ error: "invalid_grant", error_description: "PKCE code_verifier noto'g'ri." });
        return;
      }

      const accessToken = randomBytes(32).toString("base64url");
      const refreshToken = randomBytes(32).toString("base64url");
      const expiresIn = 60 * 60 * 24 * 30;
      await store.saveOAuthToken({
        tokenHash: sha256(accessToken),
        userId: rec.userId,
        refreshTokenHash: sha256(refreshToken),
        clientId: rec.clientId,
        scope: rec.scope,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      });

      res.json({
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: expiresIn,
        refresh_token: refreshToken,
        scope: rec.scope,
      });
      return;
    }

    if (grantType === "refresh_token") {
      const refresh = body.refresh_token || "";
      if (!refresh) {
        res.status(400).json({ error: "invalid_request" });
        return;
      }
      const existing = await store.findOAuthTokenByRefreshHash(sha256(refresh));
      if (!existing) {
        res.status(400).json({ error: "invalid_grant" });
        return;
      }
      await store.deleteOAuthTokenByHash(existing.tokenHash);
      const accessToken = randomBytes(32).toString("base64url");
      const nextRefresh = randomBytes(32).toString("base64url");
      const expiresIn = 60 * 60 * 24 * 30;
      await store.saveOAuthToken({
        tokenHash: sha256(accessToken),
        userId: existing.userId,
        refreshTokenHash: sha256(nextRefresh),
        clientId: existing.clientId,
        scope: existing.scope,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      });
      res.json({
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: expiresIn,
        refresh_token: nextRefresh,
        scope: existing.scope,
      });
      return;
    }

    res.status(400).json({ error: "unsupported_grant_type" });
  });
}
