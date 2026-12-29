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

    const voices = await agent.get("/api/v1/voices?gender=female");
    expect(voices.status).toBe(200);
    expect(voices.body.voices.length).toBeGreaterThanOrEqual(3);
    expect(voices.body.voices.every((v: { gender: string }) => v.gender === "female")).toBe(true);

    const keyRes = await agent.post("/api/v1/keys").send({ name: "Test ChatGPT" });
    expect(keyRes.status).toBe(201);
    const apiKey = keyRes.body.apiKey as string;
    expect(apiKey.startsWith("ovz_live_")).toBe(true);

    const mcpRes = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(mcpRes.status).toBe(200);
    expect(JSON.stringify(mcpRes.body) + mcpRes.text).toContain("synthesize_speech");
    expect(JSON.stringify(mcpRes.body) + mcpRes.text).toContain("list_voices");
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
});
