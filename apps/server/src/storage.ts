import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { appConfig } from "./config.js";

export interface AudioStorage {
  mode: "r2" | "local";
  put(key: string, buffer: Buffer, mimeType: string): Promise<{ publicUrl?: string }>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

function safeKey(key: string): string {
  const cleaned = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..")) {
    throw new Error("Noto'g'ri storage key.");
  }
  return cleaned;
}

function createLocalStorage(baseDir: string): AudioStorage {
  const root = resolve(baseDir, "files");
  return {
    mode: "local",
    async put(key, buffer) {
      const clean = safeKey(key);
      const parts = clean.split("/");
      const targetDir = parts.length > 1 ? join(root, ...parts.slice(0, -1)) : root;
      const targetFile = join(targetDir, basename(parts[parts.length - 1]));
      await mkdir(targetDir, { recursive: true });
      await writeFile(targetFile, buffer);
      return {};
    },
    async get(key) {
      const clean = safeKey(key);
      try {
        return await readFile(join(root, clean));
      } catch {
        return null;
      }
    },
    async delete(key) {
      const clean = safeKey(key);
      await rm(join(root, clean), { force: true }).catch(() => undefined);
    },
  };
}

function createR2Storage(): AudioStorage {
  const client = new S3Client({
    region: "auto",
    endpoint: appConfig.r2.endpoint,
    credentials: {
      accessKeyId: appConfig.r2.accessKeyId,
      secretAccessKey: appConfig.r2.secretAccessKey,
    },
  });

  return {
    mode: "r2",
    async put(key, buffer, mimeType) {
      const clean = safeKey(key);
      await client.send(
        new PutObjectCommand({
          Bucket: appConfig.r2.bucket,
          Key: clean,
          Body: buffer,
          ContentType: mimeType,
          CacheControl: "public, max-age=2592000",
        })
      );
      const publicUrl = appConfig.r2.publicBaseUrl
        ? `${appConfig.r2.publicBaseUrl}/${clean}`
        : undefined;
      return { publicUrl };
    },
    async get(key) {
      const clean = safeKey(key);
      try {
        const res = await client.send(
          new GetObjectCommand({ Bucket: appConfig.r2.bucket, Key: clean })
        );
        if (!res.Body) return null;
        const bytes = await res.Body.transformToByteArray();
        return Buffer.from(bytes);
      } catch {
        return null;
      }
    },
    async delete(key) {
      const clean = safeKey(key);
      await client
        .send(new DeleteObjectCommand({ Bucket: appConfig.r2.bucket, Key: clean }))
        .catch(() => undefined);
    },
  };
}

export function createAudioStorage(): AudioStorage {
  const r2Ready = Boolean(
    appConfig.r2.endpoint &&
      appConfig.r2.accessKeyId &&
      appConfig.r2.secretAccessKey &&
      appConfig.r2.bucket
  );
  return r2Ready ? createR2Storage() : createLocalStorage(appConfig.storageDir);
}
