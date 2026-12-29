import { createHash } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../index.js";

describe("server integration (auth, OpenAPI, OAuth 2.1, MCP)", () => {
  it("serves health, OpenAPI 3.1, OAuth metadata, and protects /mcp", async () => {
    const { app } = await createApp();

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const openapi = await request(app).get("/openapi.json");
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe("3.1.0");
    expect(openapi.body.paths["/api/v1/tts"]).toBeDefined();

    const prm = await request(app).get("/.well-known/oauth-protected-resource");
    expect(prm.status).toBe(200);
    expect(prm.body.resource).toMatch(/\/mcp$/);

    const asm = await request(app).get("/.well-known/oauth-authorization-server");
    expect(asm.status).toBe(200);
    expect(asm.body.code_challenge_methods_supported).toContain("S256");

    const mcpNoAuth = await request(app).post("/mcp").send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(mcpNoAuth.status).toBe(401);
  });

  it("supports admin login, API key creation, voices listing, and MCP tools/list", async () => {
    const { app } = await createApp();
    const agent = request.agent(app);

    const login = await agent.post("/api/auth/login").send({ password: "ovozlab123" });
    expect(login.status).toBe(200);
    expect(login.body.ok).toBe(true);

    const gpVoices = await agent.get("/api/v1/voices?catalog=gapiring_uz");
    expect(gpVoices.status).toBe(200);
    expect(gpVoices.body.voices.length).toBeGreaterThanOrEqual(10);
    expect(gpVoices.body.voices.every((v: { provider: string }) => v.provider === "gapiring")).toBe(true);

    const voices = await agent.get("/api/v1/voices?gender=female&catalog=navoiy_uz");
    expect(voices.status).toBe(200);
    expect(voices.body.voices.length).toBeGreaterThanOrEqual(2);
    expect(voices.body.voices.every((v: { gender: string }) => v.gender === "female")).toBe(true);
    expect(voices.body.voices.every((v: { provider: string }) => v.provider === "hf_space")).toBe(true);

    const keyRes = await agent.post("/api/v1/keys").send({ name: "Test ChatGPT" });
    expect(keyRes.status).toBe(201);
    const apiKey = keyRes.body.apiKey as string;
    expect(apiKey.startsWith("ovz_live_")).toBe(true);

    const mcpInit = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 0,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test-client", version: "1.0.0" },
        },
      });
    expect(mcpInit.status).toBe(200);
    const initText = JSON.stringify(mcpInit.body) + mcpInit.text;
    expect(initText).toContain("Gapiring v2");
    expect(initText).toContain("Navoiy TTS");
    expect(initText).toContain("hf-umid");
    expect(initText).toContain("gp-f1-news");

    const mcpRes = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(mcpRes.status).toBe(200);
    const toolsText = JSON.stringify(mcpRes.body) + mcpRes.text;
    expect(toolsText).toContain("synthesize_speech");
    expect(toolsText).toContain("list_voices");
    expect(toolsText).toContain("list_emotions");
    expect(toolsText).toContain("Aralash (mix) dialog");
    expect(toolsText).not.toContain("Doim Navoiy TTS GPU");

    const emotionsRes = await agent.get("/api/v1/emotions");
    expect(emotionsRes.status).toBe(200);
    expect(emotionsRes.body.emotions.length).toBe(31);
    expect(emotionsRes.body.dramaPresets).toContain("drama");

    const fastStatus = await agent.get("/api/v1/status/fast");
    expect(fastStatus.status).toBe(200);
    expect(fastStatus.body.emotionsCount).toBe(31);
    expect(["local", "remote"]).toContain(fastStatus.body.gapiringMode);
  });

  it("completes OAuth 2.1 DCR + PKCE S256 token flow", async () => {
    const { app } = await createApp();

    const reg = await request(app)
      .post("/oauth/register")
      .send({
        client_name: "ChatGPT Test",
        redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
      });
    expect(reg.status).toBe(201);
    const clientId = reg.body.client_id as string;

    const verifier = "super-secret-pkce-verifier-1234567890-abcdef";
    const challenge = createHash("sha256").update(verifier).digest("base64url");

    const authPost = await request(app)
      .post("/oauth/authorize")
      .type("form")
      .send({
        client_id: clientId,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        state: "xyz123",
        code_challenge: challenge,
        code_challenge_method: "S256",
        scope: "tts:write tts:read",
        password: "ovozlab123",
      });
    expect(authPost.status).toBe(302);
    const location = new URL(authPost.headers.location);
    expect(location.searchParams.get("state")).toBe("xyz123");
    const code = location.searchParams.get("code")!;

    const tokenRes = await request(app)
      .post("/oauth/token")
      .type("form")
      .send({
        grant_type: "authorization_code",
        code,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        code_verifier: verifier,
      });
    expect(tokenRes.status).toBe(200);
    expect(tokenRes.body.access_token).toBeTruthy();

    const mcpWithOAuth = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${tokenRes.body.access_token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(mcpWithOAuth.status).toBe(200);
  });

  it("isolates dictionary rules and API keys per Google user", async () => {
    const { store, app } = await createApp();

    const u1 = await store.upsertGoogleUser({
      id: "usr_one",
      googleSub: "sub_1",
      email: "one@example.com",
      name: "Birinchi",
      defaultRole: "admin",
    });
    const u2 = await store.upsertGoogleUser({
      id: "usr_two",
      googleSub: "sub_2",
      email: "two@example.com",
      name: "Ikkinchi",
      defaultRole: "user",
    });

    await store.saveRule({
      id: "rule_u1",
      userId: u1.id,
      pattern: "Ovoz1",
      replacement: "Ovoz Bir",
      isRegex: false,
      caseSensitive: false,
      createdAt: new Date().toISOString(),
    });
    await store.saveRule({
      id: "rule_u2",
      userId: u2.id,
      pattern: "Ovoz2",
      replacement: "Ovoz Ikki",
      isRegex: false,
      caseSensitive: false,
      createdAt: new Date().toISOString(),
    });

    expect((await store.listRules(u1.id)).map((r) => r.id)).toEqual(["rule_u1"]);
    expect((await store.listRules(u2.id)).map((r) => r.id)).toEqual(["rule_u2"]);

    const providersRes = await request(app).get("/api/auth/providers");
    expect(providersRes.status).toBe(200);
    expect(typeof providersRes.body.googleEnabled).toBe("boolean");
    expect(typeof providersRes.body.passwordEnabled).toBe("boolean");
  });
});
