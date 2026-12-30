import { createHash } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../index.js";
import {
  browseOrSearchMemes,
  hasMemeTags,
  isValidMemeAudioUrl,
  isValidMyInstantsSoundUrl,
  isValidOvozLabSfxUrl,
  parseInlineMemeSegments,
  parseMyInstantsHtml,
  resolveMemeForQuery,
  resolveMemeMood,
} from "../memes.js";
import { OVOZLAB_ORIGINAL_SFX, findOvozLabSfx } from "../sfx-pack.js";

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
    expect(toolsText).toContain("search_memes");
    expect(toolsText).toContain("suggest_memes_for_text");
    expect(toolsText).toContain("synthesize_with_memes");
    expect(toolsText).toContain("build_meme_timeline");
    expect(toolsText).not.toContain("$ref");
    expect(toolsText).not.toContain("anyOf");
    expect(toolsText).toContain("Aralash (mix) dialog");
    expect(toolsText).not.toContain("Doim Navoiy TTS GPU");

    const moodsRes = await agent.get("/api/v1/memes/moods");
    expect(moodsRes.status).toBe(200);
    expect(moodsRes.body.moods.length).toBeGreaterThanOrEqual(8);

    const ssrfRes = await agent.get("/api/v1/memes/audio?url=https://evil.example.com/a.mp3");
    expect(ssrfRes.status).toBe(400);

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

  it("parses MyInstants HTML, validates sound URLs, resolves moods, and parses inline [mem:] tags", () => {
    const sampleHtml = `
      <div class="instant">
        <div class="circle small-button-background" style="background-color:#FF0000;"></div>
        <button class="small-button" onclick="play('/media/sounds/vine-boom.mp3', 'loader-1', 'vine-boom-sound-70972')" type="button"></button>
        <a href="/ru/instant/vine-boom-sound-70972/" class="instant-link link-secondary">VINE BOOM SOUND</a>
      </div>
      <div class="instant">
        <div class="circle small-button-background" style="background-color:#00AAFF;"></div>
        <button class="small-button" onclick="play('/media/sounds/bad.mp3', 'loader-2', 'bad')" type="button"></button>
        <a href="/ru/instant/bad/" class="instant-link link-secondary">Sad Violin &amp; Fail</a>
      </div>
    `;
    const items = parseMyInstantsHtml(sampleHtml, "us");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      slug: "vine-boom-sound-70972",
      title: "VINE BOOM SOUND",
      soundUrl: "https://www.myinstants.com/media/sounds/vine-boom.mp3",
      color: "#FF0000",
    });
    expect(items[0].moods).toContain("shock");
    expect(items[1].title).toBe("Sad Violin & Fail");
    expect(items[1].moods).toContain("sad");

    expect(isValidMyInstantsSoundUrl("https://www.myinstants.com/media/sounds/vine-boom.mp3")).toBe(true);
    expect(isValidMyInstantsSoundUrl("https://evil.com/media/sounds/vine-boom.mp3")).toBe(false);
    expect(isValidMyInstantsSoundUrl("http://127.0.0.1/media/sounds/a.mp3")).toBe(false);

    expect(resolveMemeMood("shok")).toBe("shock");
    expect(resolveMemeMood("auto:kulgi")).toBe("laugh");
    expect(resolveMemeMood("g‘amgin")).toBe("sad");
    expect(resolveMemeMood("vine boom")).toBeUndefined();
    expect(resolveMemeMood("bruh")).toBeUndefined();
    expect(resolveMemeMood("fahh")).toBeUndefined();
    expect(resolveMemeMood("cricket")).toBeUndefined();

    expect(hasMemeTags("Salom! [mem: vine boom] Zo'r!")).toBe(true);
    expect(hasMemeTags("Oddiy matn [kulib]")).toBe(false);
    const segs = parseInlineMemeSegments("Salom! [mem: vine boom] Keyin [mem: auto] Tayyor.");
    expect(segs).toEqual([
      { type: "speech", text: "Salom!", pauseAfterMs: 120 },
      { type: "meme", query: "vine boom", pauseAfterMs: 160 },
      { type: "speech", text: "Keyin", pauseAfterMs: 120 },
      { type: "meme", query: "auto", pauseAfterMs: 160 },
      { type: "speech", text: "Tayyor.", pauseAfterMs: 0 },
    ]);
  });

  it("serves built-in OvozLab Original CC0 SFX offline with honest source labels", async () => {
    expect(OVOZLAB_ORIGINAL_SFX).toHaveLength(15);
    expect(findOvozLabSfx("whoosh")?.id).toBe("ovz-whoosh");
    expect(findOvozLabSfx("boom")?.id).toBe("ovz-boom");
    expect(isValidOvozLabSfxUrl("ovozlab://ovz-whoosh")).toBe(true);
    expect(isValidOvozLabSfxUrl("ovozlab://evil")).toBe(false);
    expect(isValidMemeAudioUrl("ovozlab://ovz-ding")).toBe(true);
    expect(isValidMemeAudioUrl("https://evil.com/x.mp3")).toBe(false);

    const list = await browseOrSearchMemes({ region: "ovozlab" });
    expect(list.source).toBe("ovozlab_original_sfx");
    expect(list.items).toHaveLength(15);
    expect(list.items[0]).toMatchObject({
      source: "ovozlab_original_sfx",
      license: "CC0 / OvozLab Original",
      region: "ovozlab",
    });

    const filtered = await browseOrSearchMemes({ query: "Whoosh", region: "ovozlab" });
    expect(filtered.items.map((i) => i.id)).toContain("ovz-whoosh");

    const resolved = await resolveMemeForQuery("Whoosh");
    expect(resolved.autoSelected).toBe(false);
    expect(resolved.item).toMatchObject({
      id: "ovz-whoosh",
      soundUrl: "ovozlab://ovz-whoosh",
      source: "ovozlab_original_sfx",
      license: "CC0 / OvozLab Original",
    });
  });
});
