import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import pg from "pg";
import type { AudioFormat, ResolvedProviderId, VoiceGender } from "@ovozlab/tts-core";

const { Pool } = pg;

export interface UserRecord {
  id: string;
  googleSub: string;
  email: string;
  name: string;
  picture?: string;
  role: "admin" | "user";
  createdAt: string;
  lastLoginAt: string;
}

export interface GenerationRecord {
  id: string;
  userId?: string;
  rawText: string;
  normalizedText: string;
  voiceId: string;
  voiceName: string;
  providerUsed: ResolvedProviderId;
  modelUsed: string;
  format: AudioFormat;
  mimeType: string;
  durationMs: number;
  charCount: number;
  chunkCount: number;
  cacheKey: string;
  storageKey: string;
  publicUrl?: string;
  source: "web" | "mcp" | "api";
  fallbackUsed: boolean;
  createdAt: string;
}

export interface CustomVoiceRecord {
  id: string;
  userId?: string;
  name: string;
  gender: VoiceGender;
  ageLabelUz: string;
  styleLabelUz: string;
  descriptionUz: string;
  referenceStorageKey: string;
  consentConfirmed: boolean;
  consentAt: string;
  createdAt: string;
}

export interface PronunciationRuleRecord {
  id: string;
  userId?: string;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  caseSensitive: boolean;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  userId?: string;
  name: string;
  prefix: string;
  keyHash: string;
  lastUsedAt?: string;
  createdAt: string;
}

export interface OAuthClientRecord {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  createdAt: string;
}

export interface OAuthCodeRecord {
  codeHash: string;
  userId?: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scope: string;
  resource?: string;
  expiresAt: string;
}

export interface OAuthTokenRecord {
  tokenHash: string;
  userId?: string;
  refreshTokenHash?: string;
  clientId: string;
  scope: string;
  expiresAt: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId?: string;
  source: "web" | "mcp" | "api" | "oauth";
  action: string;
  detail: string;
  actor: string;
  createdAt: string;
}

interface JsonDbShape {
  users: UserRecord[];
  generations: GenerationRecord[];
  customVoices: CustomVoiceRecord[];
  pronunciationRules: PronunciationRuleRecord[];
  apiKeys: ApiKeyRecord[];
  oauthClients: OAuthClientRecord[];
  oauthCodes: OAuthCodeRecord[];
  oauthTokens: OAuthTokenRecord[];
  auditLogs: AuditLogRecord[];
}

const EMPTY_DB: JsonDbShape = {
  users: [],
  generations: [],
  customVoices: [],
  pronunciationRules: [],
  apiKeys: [],
  oauthClients: [],
  oauthCodes: [],
  oauthTokens: [],
  auditLogs: [],
};

export interface DataStore {
  mode: "postgres" | "json";
  init(): Promise<void>;

  upsertGoogleUser(input: {
    id: string;
    googleSub: string;
    email: string;
    name: string;
    picture?: string;
    defaultRole: "admin" | "user";
  }): Promise<UserRecord>;
  getUserById(id: string): Promise<UserRecord | null>;
  countUsers(): Promise<number>;

  listGenerations(limit?: number, search?: string, userId?: string): Promise<GenerationRecord[]>;
  getGeneration(id: string): Promise<GenerationRecord | null>;
  findGenerationByCacheKey(cacheKey: string): Promise<GenerationRecord | null>;
  saveGeneration(rec: GenerationRecord): Promise<void>;
  deleteGeneration(id: string, userId?: string): Promise<GenerationRecord | null>;
  listExpiredGenerations(cutoffIso: string): Promise<GenerationRecord[]>;

  listCustomVoices(userId?: string): Promise<CustomVoiceRecord[]>;
  getCustomVoice(id: string): Promise<CustomVoiceRecord | null>;
  saveCustomVoice(rec: CustomVoiceRecord): Promise<void>;
  deleteCustomVoice(id: string, userId?: string): Promise<CustomVoiceRecord | null>;

  listRules(userId?: string): Promise<PronunciationRuleRecord[]>;
  saveRule(rec: PronunciationRuleRecord): Promise<void>;
  deleteRule(id: string, userId?: string): Promise<boolean>;

  listApiKeys(userId?: string): Promise<ApiKeyRecord[]>;
  findApiKeyByHash(hash: string): Promise<ApiKeyRecord | null>;
  saveApiKey(rec: ApiKeyRecord): Promise<void>;
  touchApiKey(id: string): Promise<void>;
  deleteApiKey(id: string, userId?: string): Promise<boolean>;

  saveOAuthClient(rec: OAuthClientRecord): Promise<void>;
  getOAuthClient(clientId: string): Promise<OAuthClientRecord | null>;
  saveOAuthCode(rec: OAuthCodeRecord): Promise<void>;
  consumeOAuthCode(codeHash: string): Promise<OAuthCodeRecord | null>;
  saveOAuthToken(rec: OAuthTokenRecord): Promise<void>;
  findOAuthTokenByHash(tokenHash: string): Promise<OAuthTokenRecord | null>;
  findOAuthTokenByRefreshHash(refreshHash: string): Promise<OAuthTokenRecord | null>;
  deleteOAuthTokenByHash(tokenHash: string): Promise<void>;

  addAuditLog(rec: AuditLogRecord): Promise<void>;
  listAuditLogs(limit?: number, userId?: string): Promise<AuditLogRecord[]>;
}

function owns(recordUserId: string | undefined, requestUserId: string | undefined): boolean {
  if (!requestUserId) return true; // admin / unscoped
  return recordUserId === requestUserId;
}

function createJsonStore(filePath: string): DataStore {
  let state: JsonDbShape = structuredClone(EMPTY_DB);
  let writeChain = Promise.resolve();

  const persist = () => {
    writeChain = writeChain.then(async () => {
      await mkdir(dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
      await rename(tmp, filePath);
    });
    return writeChain;
  };

  return {
    mode: "json",
    async init() {
      await mkdir(dirname(filePath), { recursive: true });
      try {
        const raw = await readFile(filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<JsonDbShape>;
        state = {
          users: parsed.users ?? [],
          generations: parsed.generations ?? [],
          customVoices: parsed.customVoices ?? [],
          pronunciationRules: parsed.pronunciationRules ?? [],
          apiKeys: parsed.apiKeys ?? [],
          oauthClients: parsed.oauthClients ?? [],
          oauthCodes: parsed.oauthCodes ?? [],
          oauthTokens: parsed.oauthTokens ?? [],
          auditLogs: parsed.auditLogs ?? [],
        };
      } catch {
        await persist();
      }
    },

    async upsertGoogleUser(input) {
      const now = new Date().toISOString();
      const existing = state.users.find((u) => u.googleSub === input.googleSub);
      if (existing) {
        existing.email = input.email;
        existing.name = input.name;
        existing.picture = input.picture;
        existing.lastLoginAt = now;
        await persist();
        return existing;
      }
      const rec: UserRecord = {
        id: input.id,
        googleSub: input.googleSub,
        email: input.email,
        name: input.name,
        picture: input.picture,
        role: input.defaultRole,
        createdAt: now,
        lastLoginAt: now,
      };
      state.users.push(rec);
      await persist();
      return rec;
    },
    async getUserById(id) {
      return state.users.find((u) => u.id === id) ?? null;
    },
    async countUsers() {
      return state.users.length;
    },

    async listGenerations(limit = 50, search, userId) {
      let rows = state.generations.filter((r) => owns(r.userId, userId));
      if (search?.trim()) {
        const q = search.toLowerCase();
        rows = rows.filter(
          (r) =>
            r.rawText.toLowerCase().includes(q) ||
            r.voiceName.toLowerCase().includes(q) ||
            r.providerUsed.toLowerCase().includes(q)
        );
      }
      return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },
    async getGeneration(id) {
      return state.generations.find((r) => r.id === id) ?? null;
    },
    async findGenerationByCacheKey(cacheKey) {
      return (
        state.generations
          .filter((r) => r.cacheKey === cacheKey)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
      );
    },
    async saveGeneration(rec) {
      state.generations.unshift(rec);
      state.generations = state.generations.slice(0, 1000);
      await persist();
    },
    async deleteGeneration(id, userId) {
      const idx = state.generations.findIndex((r) => r.id === id && owns(r.userId, userId));
      if (idx === -1) return null;
      const [removed] = state.generations.splice(idx, 1);
      await persist();
      return removed;
    },
    async listExpiredGenerations(cutoffIso) {
      return state.generations.filter((r) => r.createdAt < cutoffIso);
    },

    async listCustomVoices(userId) {
      return state.customVoices
        .filter((v) => owns(v.userId, userId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getCustomVoice(id) {
      return state.customVoices.find((v) => v.id === id) ?? null;
    },
    async saveCustomVoice(rec) {
      state.customVoices.unshift(rec);
      await persist();
    },
    async deleteCustomVoice(id, userId) {
      const idx = state.customVoices.findIndex((v) => v.id === id && owns(v.userId, userId));
      if (idx === -1) return null;
      const [removed] = state.customVoices.splice(idx, 1);
      await persist();
      return removed;
    },

    async listRules(userId) {
      return state.pronunciationRules
        .filter((r) => owns(r.userId, userId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async saveRule(rec) {
      state.pronunciationRules.unshift(rec);
      await persist();
    },
    async deleteRule(id, userId) {
      const before = state.pronunciationRules.length;
      state.pronunciationRules = state.pronunciationRules.filter(
        (r) => !(r.id === id && owns(r.userId, userId))
      );
      if (state.pronunciationRules.length === before) return false;
      await persist();
      return true;
    },

    async listApiKeys(userId) {
      return state.apiKeys
        .filter((k) => owns(k.userId, userId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async findApiKeyByHash(hash) {
      return state.apiKeys.find((k) => k.keyHash === hash) ?? null;
    },
    async saveApiKey(rec) {
      state.apiKeys.unshift(rec);
      await persist();
    },
    async touchApiKey(id) {
      const key = state.apiKeys.find((k) => k.id === id);
      if (key) {
        key.lastUsedAt = new Date().toISOString();
        await persist();
      }
    },
    async deleteApiKey(id, userId) {
      const before = state.apiKeys.length;
      state.apiKeys = state.apiKeys.filter((k) => !(k.id === id && owns(k.userId, userId)));
      if (state.apiKeys.length === before) return false;
      await persist();
      return true;
    },

    async saveOAuthClient(rec) {
      const idx = state.oauthClients.findIndex((c) => c.clientId === rec.clientId);
      if (idx >= 0) state.oauthClients[idx] = rec;
      else state.oauthClients.push(rec);
      await persist();
    },
    async getOAuthClient(clientId) {
      return state.oauthClients.find((c) => c.clientId === clientId) ?? null;
    },
    async saveOAuthCode(rec) {
      state.oauthCodes.push(rec);
      await persist();
    },
    async consumeOAuthCode(codeHash) {
      const idx = state.oauthCodes.findIndex((c) => c.codeHash === codeHash);
      if (idx === -1) return null;
      const [rec] = state.oauthCodes.splice(idx, 1);
      await persist();
      return rec;
    },
    async saveOAuthToken(rec) {
      state.oauthTokens.push(rec);
      await persist();
    },
    async findOAuthTokenByHash(tokenHash) {
      return state.oauthTokens.find((t) => t.tokenHash === tokenHash) ?? null;
    },
    async findOAuthTokenByRefreshHash(refreshHash) {
      return state.oauthTokens.find((t) => t.refreshTokenHash === refreshHash) ?? null;
    },
    async deleteOAuthTokenByHash(tokenHash) {
      state.oauthTokens = state.oauthTokens.filter((t) => t.tokenHash !== tokenHash);
      await persist();
    },

    async addAuditLog(rec) {
      state.auditLogs.unshift(rec);
      state.auditLogs = state.auditLogs.slice(0, 500);
      await persist();
    },
    async listAuditLogs(limit = 50, userId) {
      return state.auditLogs.filter((l) => owns(l.userId, userId)).slice(0, limit);
    },
  };
}

function createPostgresStore(databaseUrl: string): DataStore {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl:
      databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1")
        ? false
        : { rejectUnauthorized: false },
    max: 6,
  });

  const mapUser = (r: Record<string, unknown>): UserRecord => ({
    id: String(r.id),
    googleSub: String(r.google_sub),
    email: String(r.email),
    name: String(r.name),
    picture: r.picture ? String(r.picture) : undefined,
    role: r.role === "admin" ? "admin" : "user",
    createdAt: new Date(String(r.created_at)).toISOString(),
    lastLoginAt: new Date(String(r.last_login_at)).toISOString(),
  });

  const mapGen = (r: Record<string, unknown>): GenerationRecord => ({
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : undefined,
    rawText: String(r.raw_text),
    normalizedText: String(r.normalized_text),
    voiceId: String(r.voice_id),
    voiceName: String(r.voice_name),
    providerUsed: r.provider_used as ResolvedProviderId,
    modelUsed: String(r.model_used),
    format: r.format as AudioFormat,
    mimeType: String(r.mime_type),
    durationMs: Number(r.duration_ms),
    charCount: Number(r.char_count),
    chunkCount: Number(r.chunk_count),
    cacheKey: String(r.cache_key),
    storageKey: String(r.storage_key),
    publicUrl: r.public_url ? String(r.public_url) : undefined,
    source: r.source as "web" | "mcp" | "api",
    fallbackUsed: Boolean(r.fallback_used),
    createdAt: new Date(String(r.created_at)).toISOString(),
  });

  return {
    mode: "postgres",
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          google_sub TEXT UNIQUE NOT NULL,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          picture TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS generations (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          raw_text TEXT NOT NULL,
          normalized_text TEXT NOT NULL,
          voice_id TEXT NOT NULL,
          voice_name TEXT NOT NULL,
          provider_used TEXT NOT NULL,
          model_used TEXT NOT NULL,
          format TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          duration_ms INTEGER NOT NULL,
          char_count INTEGER NOT NULL,
          chunk_count INTEGER NOT NULL,
          cache_key TEXT NOT NULL,
          storage_key TEXT NOT NULL,
          public_url TEXT,
          source TEXT NOT NULL,
          fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_generations_cache_key ON generations(cache_key);
        CREATE TABLE IF NOT EXISTS custom_voices (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          name TEXT NOT NULL,
          gender TEXT NOT NULL,
          age_label_uz TEXT NOT NULL,
          style_label_uz TEXT NOT NULL,
          description_uz TEXT NOT NULL,
          reference_storage_key TEXT NOT NULL,
          consent_confirmed BOOLEAN NOT NULL,
          consent_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS pronunciation_rules (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          pattern TEXT NOT NULL,
          replacement TEXT NOT NULL,
          is_regex BOOLEAN NOT NULL DEFAULT FALSE,
          case_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS api_keys (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          name TEXT NOT NULL,
          prefix TEXT NOT NULL,
          key_hash TEXT UNIQUE NOT NULL,
          last_used_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS oauth_clients (
          client_id TEXT PRIMARY KEY,
          client_name TEXT NOT NULL,
          redirect_uris JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS oauth_codes (
          code_hash TEXT PRIMARY KEY,
          user_id TEXT,
          client_id TEXT NOT NULL,
          redirect_uri TEXT NOT NULL,
          code_challenge TEXT NOT NULL,
          code_challenge_method TEXT NOT NULL,
          scope TEXT NOT NULL,
          resource TEXT,
          expires_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS oauth_tokens (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT,
          refresh_token_hash TEXT,
          client_id TEXT NOT NULL,
          scope TEXT NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          source TEXT NOT NULL,
          action TEXT NOT NULL,
          detail TEXT NOT NULL,
          actor TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        -- Idempotent migration for existing tables created before multi-user Google Auth
        ALTER TABLE generations ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE custom_voices ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE pronunciation_rules ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE oauth_codes ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS user_id TEXT;
        ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_id TEXT;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_generations_user_id ON generations(user_id);
        CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
      `);
    },

    async upsertGoogleUser(input) {
      const { rows } = await pool.query(
        `INSERT INTO users (id, google_sub, email, name, picture, role, created_at, last_login_at)
         VALUES ($1,$2,$3,$4,$5,$6,NOW(),NOW())
         ON CONFLICT (google_sub) DO UPDATE
           SET email = EXCLUDED.email,
               name = EXCLUDED.name,
               picture = EXCLUDED.picture,
               last_login_at = NOW()
         RETURNING *`,
        [input.id, input.googleSub, input.email, input.name, input.picture ?? null, input.defaultRole]
      );
      return mapUser(rows[0]);
    },
    async getUserById(id) {
      const { rows } = await pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
      return rows[0] ? mapUser(rows[0]) : null;
    },
    async countUsers() {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM users`);
      return Number(rows[0]?.n ?? 0);
    },

    async listGenerations(limit = 50, search, userId) {
      const clauses: string[] = [];
      const params: unknown[] = [];
      if (userId) {
        params.push(userId);
        clauses.push(`user_id = $${params.length}`);
      }
      if (search?.trim()) {
        params.push(`%${search.trim()}%`);
        clauses.push(
          `(raw_text ILIKE $${params.length} OR voice_name ILIKE $${params.length} OR provider_used ILIKE $${params.length})`
        );
      }
      params.push(limit);
      const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      const { rows } = await pool.query(
        `SELECT * FROM generations ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
        params
      );
      return rows.map(mapGen);
    },
    async getGeneration(id) {
      const { rows } = await pool.query(`SELECT * FROM generations WHERE id = $1`, [id]);
      return rows[0] ? mapGen(rows[0]) : null;
    },
    async findGenerationByCacheKey(cacheKey) {
      const { rows } = await pool.query(
        `SELECT * FROM generations WHERE cache_key = $1 ORDER BY created_at DESC LIMIT 1`,
        [cacheKey]
      );
      return rows[0] ? mapGen(rows[0]) : null;
    },
    async saveGeneration(r) {
      await pool.query(
        `INSERT INTO generations (id, user_id, raw_text, normalized_text, voice_id, voice_name, provider_used, model_used, format, mime_type, duration_ms, char_count, chunk_count, cache_key, storage_key, public_url, source, fallback_used, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          r.id,
          r.userId ?? null,
          r.rawText,
          r.normalizedText,
          r.voiceId,
          r.voiceName,
          r.providerUsed,
          r.modelUsed,
          r.format,
          r.mimeType,
          r.durationMs,
          r.charCount,
          r.chunkCount,
          r.cacheKey,
          r.storageKey,
          r.publicUrl ?? null,
          r.source,
          r.fallbackUsed,
          r.createdAt,
        ]
      );
    },
    async deleteGeneration(id, userId) {
      const { rows } = userId
        ? await pool.query(`DELETE FROM generations WHERE id = $1 AND user_id = $2 RETURNING *`, [
            id,
            userId,
          ])
        : await pool.query(`DELETE FROM generations WHERE id = $1 RETURNING *`, [id]);
      return rows[0] ? mapGen(rows[0]) : null;
    },
    async listExpiredGenerations(cutoffIso) {
      const { rows } = await pool.query(`SELECT * FROM generations WHERE created_at < $1`, [
        cutoffIso,
      ]);
      return rows.map(mapGen);
    },

    async listCustomVoices(userId) {
      const { rows } = userId
        ? await pool.query(`SELECT * FROM custom_voices WHERE user_id = $1 ORDER BY created_at DESC`, [
            userId,
          ])
        : await pool.query(`SELECT * FROM custom_voices ORDER BY created_at DESC`);
      return rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        name: String(r.name),
        gender: r.gender as VoiceGender,
        ageLabelUz: String(r.age_label_uz),
        styleLabelUz: String(r.style_label_uz),
        descriptionUz: String(r.description_uz),
        referenceStorageKey: String(r.reference_storage_key),
        consentConfirmed: Boolean(r.consent_confirmed),
        consentAt: new Date(String(r.consent_at)).toISOString(),
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));
    },
    async getCustomVoice(id) {
      const { rows } = await pool.query(`SELECT * FROM custom_voices WHERE id = $1`, [id]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        name: String(r.name),
        gender: r.gender as VoiceGender,
        ageLabelUz: String(r.age_label_uz),
        styleLabelUz: String(r.style_label_uz),
        descriptionUz: String(r.description_uz),
        referenceStorageKey: String(r.reference_storage_key),
        consentConfirmed: Boolean(r.consent_confirmed),
        consentAt: new Date(String(r.consent_at)).toISOString(),
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },
    async saveCustomVoice(v) {
      await pool.query(
        `INSERT INTO custom_voices (id, user_id, name, gender, age_label_uz, style_label_uz, description_uz, reference_storage_key, consent_confirmed, consent_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          v.id,
          v.userId ?? null,
          v.name,
          v.gender,
          v.ageLabelUz,
          v.styleLabelUz,
          v.descriptionUz,
          v.referenceStorageKey,
          v.consentConfirmed,
          v.consentAt,
          v.createdAt,
        ]
      );
    },
    async deleteCustomVoice(id, userId) {
      const { rows } = userId
        ? await pool.query(`DELETE FROM custom_voices WHERE id = $1 AND user_id = $2 RETURNING *`, [
            id,
            userId,
          ])
        : await pool.query(`DELETE FROM custom_voices WHERE id = $1 RETURNING *`, [id]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        name: String(r.name),
        gender: r.gender as VoiceGender,
        ageLabelUz: String(r.age_label_uz),
        styleLabelUz: String(r.style_label_uz),
        descriptionUz: String(r.description_uz),
        referenceStorageKey: String(r.reference_storage_key),
        consentConfirmed: Boolean(r.consent_confirmed),
        consentAt: new Date(String(r.consent_at)).toISOString(),
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },

    async listRules(userId) {
      const { rows } = userId
        ? await pool.query(
            `SELECT * FROM pronunciation_rules WHERE user_id = $1 ORDER BY created_at DESC`,
            [userId]
          )
        : await pool.query(`SELECT * FROM pronunciation_rules ORDER BY created_at DESC`);
      return rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        pattern: String(r.pattern),
        replacement: String(r.replacement),
        isRegex: Boolean(r.is_regex),
        caseSensitive: Boolean(r.case_sensitive),
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));
    },
    async saveRule(r) {
      await pool.query(
        `INSERT INTO pronunciation_rules (id, user_id, pattern, replacement, is_regex, case_sensitive, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [r.id, r.userId ?? null, r.pattern, r.replacement, r.isRegex, r.caseSensitive, r.createdAt]
      );
    },
    async deleteRule(id, userId) {
      const res = userId
        ? await pool.query(`DELETE FROM pronunciation_rules WHERE id = $1 AND user_id = $2`, [
            id,
            userId,
          ])
        : await pool.query(`DELETE FROM pronunciation_rules WHERE id = $1`, [id]);
      return (res.rowCount ?? 0) > 0;
    },

    async listApiKeys(userId) {
      const { rows } = userId
        ? await pool.query(`SELECT * FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC`, [
            userId,
          ])
        : await pool.query(`SELECT * FROM api_keys ORDER BY created_at DESC`);
      return rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        name: String(r.name),
        prefix: String(r.prefix),
        keyHash: String(r.key_hash),
        lastUsedAt: r.last_used_at ? new Date(String(r.last_used_at)).toISOString() : undefined,
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));
    },
    async findApiKeyByHash(hash) {
      const { rows } = await pool.query(`SELECT * FROM api_keys WHERE key_hash = $1`, [hash]);
      const r = rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        name: String(r.name),
        prefix: String(r.prefix),
        keyHash: String(r.key_hash),
        lastUsedAt: r.last_used_at ? new Date(String(r.last_used_at)).toISOString() : undefined,
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },
    async saveApiKey(k) {
      await pool.query(
        `INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
        [k.id, k.userId ?? null, k.name, k.prefix, k.keyHash, k.createdAt]
      );
    },
    async touchApiKey(id) {
      await pool.query(`UPDATE api_keys SET last_used_at = NOW() WHERE id = $1`, [id]);
    },
    async deleteApiKey(id, userId) {
      const res = userId
        ? await pool.query(`DELETE FROM api_keys WHERE id = $1 AND user_id = $2`, [id, userId])
        : await pool.query(`DELETE FROM api_keys WHERE id = $1`, [id]);
      return (res.rowCount ?? 0) > 0;
    },

    async saveOAuthClient(c) {
      await pool.query(
        `INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (client_id) DO UPDATE SET client_name = EXCLUDED.client_name, redirect_uris = EXCLUDED.redirect_uris`,
        [c.clientId, c.clientName, JSON.stringify(c.redirectUris), c.createdAt]
      );
    },
    async getOAuthClient(clientId) {
      const { rows } = await pool.query(`SELECT * FROM oauth_clients WHERE client_id = $1`, [
        clientId,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        clientId: String(r.client_id),
        clientName: String(r.client_name),
        redirectUris: Array.isArray(r.redirect_uris) ? (r.redirect_uris as string[]) : [],
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },
    async saveOAuthCode(c) {
      await pool.query(
        `INSERT INTO oauth_codes (code_hash, user_id, client_id, redirect_uri, code_challenge, code_challenge_method, scope, resource, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          c.codeHash,
          c.userId ?? null,
          c.clientId,
          c.redirectUri,
          c.codeChallenge,
          c.codeChallengeMethod,
          c.scope,
          c.resource ?? null,
          c.expiresAt,
        ]
      );
    },
    async consumeOAuthCode(codeHash) {
      const { rows } = await pool.query(`DELETE FROM oauth_codes WHERE code_hash = $1 RETURNING *`, [
        codeHash,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        codeHash: String(r.code_hash),
        userId: r.user_id ? String(r.user_id) : undefined,
        clientId: String(r.client_id),
        redirectUri: String(r.redirect_uri),
        codeChallenge: String(r.code_challenge),
        codeChallengeMethod: String(r.code_challenge_method),
        scope: String(r.scope),
        resource: r.resource ? String(r.resource) : undefined,
        expiresAt: new Date(String(r.expires_at)).toISOString(),
      };
    },
    async saveOAuthToken(t) {
      await pool.query(
        `INSERT INTO oauth_tokens (token_hash, user_id, refresh_token_hash, client_id, scope, expires_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          t.tokenHash,
          t.userId ?? null,
          t.refreshTokenHash ?? null,
          t.clientId,
          t.scope,
          t.expiresAt,
          t.createdAt,
        ]
      );
    },
    async findOAuthTokenByHash(tokenHash) {
      const { rows } = await pool.query(`SELECT * FROM oauth_tokens WHERE token_hash = $1`, [
        tokenHash,
      ]);
      const r = rows[0];
      if (!r) return null;
      return {
        tokenHash: String(r.token_hash),
        userId: r.user_id ? String(r.user_id) : undefined,
        refreshTokenHash: r.refresh_token_hash ? String(r.refresh_token_hash) : undefined,
        clientId: String(r.client_id),
        scope: String(r.scope),
        expiresAt: new Date(String(r.expires_at)).toISOString(),
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },
    async findOAuthTokenByRefreshHash(refreshHash) {
      const { rows } = await pool.query(
        `SELECT * FROM oauth_tokens WHERE refresh_token_hash = $1`,
        [refreshHash]
      );
      const r = rows[0];
      if (!r) return null;
      return {
        tokenHash: String(r.token_hash),
        userId: r.user_id ? String(r.user_id) : undefined,
        refreshTokenHash: r.refresh_token_hash ? String(r.refresh_token_hash) : undefined,
        clientId: String(r.client_id),
        scope: String(r.scope),
        expiresAt: new Date(String(r.expires_at)).toISOString(),
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    },
    async deleteOAuthTokenByHash(tokenHash) {
      await pool.query(`DELETE FROM oauth_tokens WHERE token_hash = $1`, [tokenHash]);
    },

    async addAuditLog(l) {
      await pool.query(
        `INSERT INTO audit_logs (id, user_id, source, action, detail, actor, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [l.id, l.userId ?? null, l.source, l.action, l.detail, l.actor, l.createdAt]
      );
    },
    async listAuditLogs(limit = 50, userId) {
      const { rows } = userId
        ? await pool.query(`SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`, [
            userId,
            limit,
          ])
        : await pool.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1`, [limit]);
      return rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : undefined,
        source: r.source as AuditLogRecord["source"],
        action: String(r.action),
        detail: String(r.detail),
        actor: String(r.actor),
        createdAt: new Date(String(r.created_at)).toISOString(),
      }));
    },
  };
}

export function createDataStore(databaseUrl: string, storageDir: string): DataStore {
  if (databaseUrl) {
    return createPostgresStore(databaseUrl);
  }
  return createJsonStore(join(storageDir, "db.json"));
}
