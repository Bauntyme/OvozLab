import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { shutdownGapiringWorker } from "@ovozlab/tts-core";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { appConfig } from "./config.js";
import { registerGoogleAuthRoutes } from "./google-auth.js";
import { registerMcpEndpoint } from "./mcp.js";
import { registerOAuthRoutes } from "./oauth.js";
import { registerApiRoutes } from "./routes.js";
import { createAudioStorage } from "./storage.js";
import { createDataStore } from "./store.js";

export async function createApp() {
  const store = createDataStore(appConfig.databaseUrl, appConfig.storageDir);
  await store.init();
  const storage = createAudioStorage();

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  registerGoogleAuthRoutes(app, store);
  registerOAuthRoutes(app, store);
  registerApiRoutes(app, store, storage);
  registerMcpEndpoint(app, store, storage);

  // Built React Studio UI (Render'da bitta portda!)
  const webDist = resolve(process.cwd(), "../web/dist");
  const webDistAlt = resolve(process.cwd(), "apps/web/dist");
  const staticDir = existsSync(webDist) ? webDist : existsSync(webDistAlt) ? webDistAlt : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get("*", (req, res) => {
      if (
        req.path.startsWith("/api/") ||
        req.path.startsWith("/mcp") ||
        req.path.startsWith("/oauth/") ||
        req.path.startsWith("/.well-known/")
      ) {
        res.status(404).json({ error: "Topilmadi." });
        return;
      }
      res.sendFile(resolve(staticDir, "index.html"));
    });
  }

  // R2 / disk auto-cleanup (10 GB bepul joy to'lib qolmasligi uchun)
  const runCleanup = async () => {
    if (appConfig.audioTtlDays <= 0) return;
    const cutoff = new Date(Date.now() - appConfig.audioTtlDays * 86400 * 1000).toISOString();
    const expired = await store.listExpiredGenerations(cutoff);
    for (const item of expired) {
      await storage.delete(item.storageKey);
      await store.deleteGeneration(item.id);
    }
  };

  return { app, store, storage, runCleanup };
}

async function main() {
  const { app, store, storage, runCleanup } = await createApp();
  runCleanup().catch(() => undefined);
  setInterval(() => runCleanup().catch(() => undefined), 6 * 60 * 60 * 1000).unref();

  const server = app.listen(appConfig.port, "0.0.0.0", () => {
    console.log(
      `[OvozLab] Server ishga tushdi: http://localhost:${appConfig.port} (db=${store.mode}, storage=${storage.mode})`
    );
    console.log(`[OvozLab] MCP Streamable HTTP: ${appConfig.publicBaseUrl}/mcp`);
    console.log(`[OvozLab] OpenAPI 3.1: ${appConfig.publicBaseUrl}/openapi.json`);
  });

  const shutdown = () => {
    shutdownGapiringWorker();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

// Testlarda import qilinganda main() ishga tushmasligi uchun
if (process.argv[1]?.endsWith("index.js") || process.argv[1]?.endsWith("index.ts")) {
  main().catch((err) => {
    console.error("[OvozLab] Startup xatosi:", err);
    process.exit(1);
  });
}
