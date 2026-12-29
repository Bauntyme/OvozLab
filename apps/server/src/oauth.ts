import { createHash, randomBytes } from "node:crypto";
import type { Express, Request, Response } from "express";
import { appConfig } from "./config.js";
import { sha256, verifyAdminPassword } from "./auth.js";
import type { DataStore } from "./store.js";

function getBaseUrl(req: Request): string {
  if (process.env.PUBLIC_BASE_URL?.trim()) {
    return appConfig.publicBaseUrl;
  }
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
    if (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) {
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
  error?: string;
}): string {
  const errHtml = params.error
    ? `<div style="background:#3b1318;border:1px solid #ef4444;color:#fecaca;padding:10px 12px;border-radius:10px;margin-bottom:14px;font-size:14px;">${escapeHtml(params.error)}</div>`
    : "";
  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>OvozLab — ChatGPT MCP Ruxsat</title>
<style>
  body { margin:0; font-family:Inter,system-ui,sans-serif; background:#090b10; color:#f3f4f6; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:16px; }
  .card { width:100%; max-width:420px; background:#11141c; border:1px solid rgba(255,255,255,.1); border-radius:18px; padding:28px; box-shadow:0 24px 60px rgba(0,0,0,.5); }
  .badge { display:inline-block; background:rgba(124,92,255,.18); color:#c4b5fd; font-size:12px; font-weight:600; padding:4px 10px; border-radius:999px; margin-bottom:12px; }
  h1 { margin:0 0 8px; font-size:22px; }
  p { margin:0 0 18px; color:#9ca3af; font-size:14px; line-height:1.5; }
  label { display:block; font-size:13px; color:#d1d5db; margin-bottom:6px; }
  input[type=password] { width:100%; box-sizing:border-box; padding:12px; border-radius:10px; border:1px solid rgba(255,255,255,.14); background:#0a0d14; color:#fff; font-size:15px; margin-bottom:16px; }
  button { width:100%; padding:12px; border-radius:10px; border:0; background:linear-gradient(135deg,#7c5cff,#14b8a6); color:#fff; font-weight:600; font-size:15px; cursor:pointer; }
  .meta { margin-top:14px; font-size:12px; color:#6b7280; word-break:break-all; }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">OvozLab MCP • OAuth 2.1</div>
    <h1>Ulashga ruxsat berasizmi?</h1>
    <p><strong>${escapeHtml(params.clientName)}</strong> sizning OvozLab TTS Studio’ingizga (o‘zbekcha ovoz yaratish, ovozlar ro‘yxati va talaffuz lug‘ati) ulanmoqchi.</p>
    ${errHtml}
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}"/>
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}"/>
      <input type="hidden" name="state" value="${escapeHtml(params.state)}"/>
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}"/>
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}"/>
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}"/>
      <input type="hidden" name="resource" value="${escapeHtml(params.resource)}"/>
      <label for="pw">Admin parol</label>
      <input id="pw" name="password" type="password" required placeholder="OvozLab parolingizni kiriting"/>
      <button type="submit">Ruxsat berish va ulash</button>
    </form>
    <div class="meta">Redirect: ${escapeHtml(params.redirectUri)}</div>
  </div>
</body>
</html>`;
}

/**
 * MCP OAuth 2.1 Authorization Server (ChatGPT Custom MCP Plugin bilan mos).
 * Qo'llab-quvvatlaydi: RFC 9728, RFC 8414, DCR (RFC 7591), PKCE S256, Refresh Token.
 */
export function registerOAuthRoutes(app: Express, store: DataStore): void {
  // RFC 9728 — Protected Resource Metadata
  app.get("/.well-known/oauth-protected-resource", (req: Request, res: Response) => {
    const base = getBaseUrl(req);
    res.json({
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["tts:write", "tts:read"],
    });
  });

  // Ba'zi klientlar path-scoped variantini so'raydi
  app.get("/.well-known/oauth-protected-resource/mcp", (req: Request, res: Response) => {
    const base = getBaseUrl(req);
    res.json({
      resource: `${base}/mcp`,
      authorization_servers: [base],
      bearer_methods_supported: ["header"],
      scopes_supported: ["tts:write", "tts:read"],
    });
  });

  // RFC 8414 — Authorization Server Metadata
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

  // RFC 7591 — Dynamic Client Registration (ChatGPT avtomatik ro'yxatdan o'tadi)
  app.post("/oauth/register", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      client_name?: string;
      redirect_uris?: string[];
    };
    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((u) => typeof u === "string" && isAllowedRedirectUri(u))
      : [];

    if (redirectUris.length === 0) {
      res.status(400).json({ error: "invalid_redirect_uri", error_description: "Kamida bitta HTTPS/localhost redirect_uri kerak." });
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

  // Authorization Consent UI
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
    const password = body.password || "";

    if (!isAllowedRedirectUri(redirectUri) || !codeChallenge || codeChallengeMethod !== "S256") {
      res.status(400).send("Noto'g'ri OAuth so'rovi.");
      return;
    }

    const client = await store.getOAuthClient(clientId);
    if (client && !client.redirectUris.includes(redirectUri)) {
      res.status(400).send("redirect_uri mos kelmadi.");
      return;
    }

    if (!verifyAdminPassword(password)) {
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
          error: "Parol noto‘g‘ri. Qaytadan urinib ko‘ring.",
        })
      );
      return;
    }

    const rawCode = randomBytes(24).toString("base64url");
    await store.saveOAuthCode({
      codeHash: sha256(rawCode),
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
      source: "oauth",
      action: "oauth_authorize",
      detail: `${client?.clientName || clientId} ulandi`,
      actor: `admin:${appConfig.adminUsername}`,
      createdAt: new Date().toISOString(),
    });

    const target = new URL(redirectUri);
    target.searchParams.set("code", rawCode);
    if (state) target.searchParams.set("state", state);
    res.redirect(302, target.toString());
  });

  // Token exchange (authorization_code & refresh_token)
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
      const expiresIn = 60 * 60 * 24 * 30; // 30 kun
      await store.saveOAuthToken({
        tokenHash: sha256(accessToken),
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
