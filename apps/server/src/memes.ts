import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  FORMAT_META,
  stitchAndMasterAudio,
  synthesizeSpeech,
  type AudioFormat,
  type AudioSegmentBuffer,
  type ProviderConfig,
  type ResolvedProviderId,
  type VoiceInfo,
} from "@ovozlab/tts-core";
import { DRAMA_EMOTIONS, type EmotionKey, type PronunciationRule } from "@ovozlab/uzbek-nlp";
import {
  findOvozLabSfx,
  renderOvozLabSfxMp3,
  renderOvozLabSfxWav,
  searchOvozLabSfx,
  type OvozLabSfxSpec,
} from "./sfx-pack.js";

const execFileAsync = promisify(execFile);

export const MYINSTANTS_BASE = "https://www.myinstants.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ALLOWED_SOUND_URL = /^https:\/\/www\.myinstants\.com\/media\/sounds\/[A-Za-z0-9._%\-/]+$/;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_MEME_BYTES = 3 * 1024 * 1024; // 3 MB safety cap for Render Free 512 MB RAM
const LIST_CACHE_TTL_MS = 15 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_AUDIO_CACHE_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_CACHE_ITEMS = 32;

export type MemeRegion = "ovozlab" | "us" | "ru" | "all" | "tr" | "uk";
export type MemeMoodId =
  | "shock"
  | "laugh"
  | "fail"
  | "sad"
  | "victory"
  | "drama"
  | "suspense"
  | "cringe"
  | "angry"
  | "effect";

export interface MemeMoodMeta {
  id: MemeMoodId;
  labelUz: string;
  labelEn: string;
  queries: string[];
  aliases: string[];
  scriptPatterns: RegExp[];
}

export interface MemeItem {
  id: string;
  slug: string;
  title: string;
  soundUrl: string;
  pageUrl: string;
  color: string;
  region: MemeRegion;
  moods: MemeMoodId[];
  source: "ovozlab_original_sfx" | "third_party_sfx_catalog";
  license?: string;
}

export interface UsedMemeInfo {
  query: string;
  title: string;
  slug: string;
  soundUrl: string;
  pageUrl: string;
  moods: MemeMoodId[];
  positionIndex: number;
  durationMs: number;
  autoSelected: boolean;
  source?: "ovozlab_original_sfx" | "third_party_sfx_catalog";
  license?: string;
}

export interface MemeListResponse {
  items: MemeItem[];
  region: MemeRegion;
  page: number;
  query: string;
  mood?: MemeMoodId;
  hasMore: boolean;
  source: "ovozlab_original_sfx" | "mixed" | "third_party_sfx_catalog";
  sourceUrl: string;
}

export const MEME_MOODS: MemeMoodMeta[] = [
  {
    id: "shock",
    labelUz: "Shok / Hayrat",
    labelEn: "Shock",
    queries: ["vine boom", "nani", "metal pipe", "what the hell"],
    aliases: ["shock", "shok", "hayrat", "ajab", "sudden"],
    scriptPatterns: [
      /\?\!|!\?/,
      /\b(shok|dahshat|ishonmayman|nima\s*\?!|birdan|kutilmaganda|voy\s+dod|ana\s+xolos|tushunarsiz)\b/i,
    ],
  },
  {
    id: "laugh",
    labelUz: "Kulgi / Hazil",
    labelEn: "Laugh",
    queries: ["risitas", "sitcom laugh", "oh no no laugh", "goofy laugh"],
    aliases: ["laugh", "laughs", "kulgi", "kulgu", "kulib", "hazil", "prikol", "funny", "xaxaxa"],
    scriptPatterns: [/\b(kulgi|kulib|hazil|prikol|xaxa|haha|qiziq|kulishdi|yumor)\b/i],
  },
  {
    id: "fail",
    labelUz: "Fail / Xato",
    labelEn: "Fail",
    queries: ["bruh", "spongebob fail", "windows error", "sad trombone"],
    aliases: ["fail", "xato", "yutqaz", "barbod", "uyat", "rasvo"],
    scriptPatterns: [/\b(xato|barbod|yutqaz|buzildi|quladi|fail|rasvo|uyat|ishlamadi|ketdi|bruh|foydasiz)\b/i],
  },
  {
    id: "sad",
    labelUz: "G‘amgin / Tragik",
    labelEn: "Sad",
    queries: ["sad violin", "emotional damage", "titanic flute", "sad trombone"],
    aliases: ["sad", "xafa", "gamgin", "g'amgin", "g‘amgin", "yigla", "tragik", "alam", "afsus"],
    scriptPatterns: [/\b(afsus|xafa|g['‘’]amgin|yig['‘’]la|yurak|ketdi|qaytmadi|alam|armon|bechora)\b/i],
  },
  {
    id: "victory",
    labelUz: "G‘alaba / Zo‘r",
    labelEn: "Victory",
    queries: ["mlg airhorn", "applause", "wow anime", "tada"],
    aliases: ["victory", "win", "galaba", "g'alaba", "g‘alaba", "zor", "zo'r", "zo‘r", "ura", "malades", "qarsak", "barakalla"],
    scriptPatterns: [/\b(g['‘’]alaba|ura|qoyil|malades|barakalla|uddaladik|zo['‘’]r|a['‘’]lo|muborak|yutdik)\b/i],
  },
  {
    id: "drama",
    labelUz: "Drama / Kino",
    labelEn: "Drama",
    queries: ["dun dun dun", "dramatic chipmunk", "vine boom", "law and order"],
    aliases: ["drama", "dramatik", "kino", "teatr", "epic", "epik", "cliffhanger"],
    scriptPatterns: [/\b(ammo|biroq|nihoyat|lekin\s+hech\s+kim|aslida|sir|taqdir|kutilmagan|oxirida)\b/i],
  },
  {
    id: "suspense",
    labelUz: "Sirli / Tarang",
    labelEn: "Suspense",
    queries: ["among us", "x files", "prowler", "dun dun dun"],
    aliases: ["suspense", "sirli", "tarang", "qorqinchli", "qo'rqinchli", "qo‘rqinchli", "vahima", "xavf", "horror"],
    scriptPatterns: [/\b(sirli|jimjit|qorong['‘’]i|xavf|qo['‘’]rq|soyasi|eshik\s+ortida|kimdir|gumon)\b/i],
  },
  {
    id: "cringe",
    labelUz: "Noqulay / Jimjit",
    labelEn: "Cringe",
    queries: ["cricket", "record scratch", "windows xp shutdown", "curb your enthusiasm"],
    aliases: ["cringe", "jimjit", "noqulay", "awkward", "chigirtka", "sukut"],
    scriptPatterns: [/\b(jim\s+bo['‘’]ldi|hech\s+kim\s+javob|noqulay|sukut|jimjitlik|tuxta|to['‘’]xta|kringe)\b/i],
  },
  {
    id: "angry",
    labelUz: "Jahl / Zarba",
    labelEn: "Angry",
    queries: ["emotional damage", "metal pipe", "get out", "fahh"],
    aliases: ["angry", "jahl", "asabiy", "g'azab", "g‘azab", "zarba", "urish", "rage"],
    scriptPatterns: [/\b(jahl|asab|bas\s+qil|yetar|tartibsizlik|yo['‘’]qol|chiq\s+ket|g['‘’]azab)\b/i],
  },
  {
    id: "effect",
    labelUz: "Ovozli effekt",
    labelEn: "SFX",
    queries: ["record scratch", "whoosh", "ding", "pop"],
    aliases: ["effect", "sfx", "effekt", "o'tish", "o‘tish"],
    scriptPatterns: [],
  },
];

const MOOD_BY_ID = new Map<MemeMoodId, MemeMoodMeta>(MEME_MOODS.map((m) => [m.id, m]));

const listCache = new Map<string, { expiresAt: number; data: MemeListResponse }>();
const audioCache = new Map<string, { buffer: Buffer; bytes: number; ts: number }>();
let audioCacheBytes = 0;

export function isValidMyInstantsSoundUrl(raw: string): boolean {
  try {
    const trimmed = raw.trim();
    if (!ALLOWED_SOUND_URL.test(trimmed)) return false;
    const u = new URL(trimmed);
    return u.protocol === "https:" && u.hostname === "www.myinstants.com" && u.pathname.startsWith("/media/sounds/");
  } catch {
    return false;
  }
}

export function isValidOvozLabSfxUrl(raw: string): boolean {
  return /^ovozlab:\/\/ovz-[a-z0-9-]+$/i.test(raw.trim());
}

export function isValidMemeAudioUrl(raw: string): boolean {
  return isValidOvozLabSfxUrl(raw) || isValidMyInstantsSoundUrl(raw);
}

function sfxToMemeItem(spec: OvozLabSfxSpec): MemeItem {
  return {
    id: spec.id,
    slug: spec.slug,
    title: spec.title,
    soundUrl: `ovozlab://${spec.id}`,
    pageUrl: "",
    color: spec.color,
    region: "ovozlab",
    moods: spec.moods,
    source: "ovozlab_original_sfx",
    license: "CC0 / OvozLab Original",
  };
}

export function normalizeMemeRegion(raw?: string): MemeRegion {
  const v = (raw || "us").trim().toLowerCase();
  if (v === "ovozlab" || v === "ru" || v === "all" || v === "tr" || v === "uk" || v === "us") return v;
  return "us";
}

export function resolveMemeMood(raw?: string): MemeMoodId | undefined {
  if (!raw) return undefined;
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/^auto[:\s-]*/, "")
    .replace(/['‘’ʼʻ]/g, "'");
  if (!clean) return undefined;
  for (const mood of MEME_MOODS) {
    if (mood.id === clean) return mood.id;
    if (mood.aliases.some((a) => a.replace(/['‘’ʼʻ]/g, "'") === clean)) return mood.id;
  }
  return undefined;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}

function classifyMoodsFromTitle(title: string, slug: string): MemeMoodId[] {
  const text = `${title} ${slug.replace(/-/g, " ")}`.toLowerCase();
  const moods: MemeMoodId[] = [];
  if (/\b(boom|vine|shock|nani|omg|wtf|what the|pipe|gasp|alert|bang|explode|nuke)\b/.test(text)) {
    moods.push("shock");
  }
  if (/\b(laugh|haha|lol|risitas|kekw|giggle|chuckle|funny|goofy|comedy|sitcom|wheeze|cackle)\b/.test(text)) {
    moods.push("laugh");
  }
  if (/\b(bruh|fail|error|wasted|oof|trombone|sad|wrong|buzzer|windows|spongebob|curb|fart|rip)\b/.test(text)) {
    moods.push("fail");
  }
  if (/\b(sad|violin|cry|emotional|titanic|depression|sorry|pain|alone|guts|hello darkness)\b/.test(text)) {
    moods.push("sad");
  }
  if (/\b(win|victory|applause|clap|airhorn|mlg|tada|congrat|yay|cheering|wow|fanfare|epic|sigma|gigachad)\b/.test(text)) {
    moods.push("victory");
  }
  if (/\b(drama|dun dun|chipmunk|law and order|dramatic|orchestra|thunder|trailer|vine boom|to be continued)\b/.test(text)) {
    moods.push("drama");
  }
  if (/\b(suspense|among us|sus|x files|horror|scary|creepy|prowler|ghost|thriller|scream|fah)\b/.test(text)) {
    moods.push("suspense");
  }
  if (/\b(cricket|awkward|cringe|silence|scratch|shutdown|huh|blink|cricket)\b/.test(text)) {
    moods.push("cringe");
  }
  if (/\b(angry|mad|rage|get out|shut up|bonk|slap|punch|pipe|fahh|scream|nooo)\b/.test(text)) {
    moods.push("angry");
  }
  if (/\b(sfx|whoosh|pop|click|ding|bell|beep|horn|whistle|scratch|transition|sound effect|boing|zap|laser)\b/.test(text)) {
    moods.push("effect");
  }
  return moods.length > 0 ? moods : ["effect"];
}

export function parseMyInstantsHtml(html: string, region: MemeRegion): MemeItem[] {
  const items: MemeItem[] = [];
  const seen = new Set<string>();
  const parts = html.split(/<div\s+class="instant">/i);

  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].slice(0, 1400);
    const playMatch = block.match(/play\(\s*'([^']+\.mp3)'\s*,\s*'[^']*'\s*,\s*'([^']+)'/i);
    if (!playMatch) continue;
    const rawSoundPath = playMatch[1].trim();
    const slug = playMatch[2].trim();
    if (!rawSoundPath.startsWith("/media/sounds/")) continue;
    const soundUrl = `${MYINSTANTS_BASE}${rawSoundPath}`;
    if (!isValidMyInstantsSoundUrl(soundUrl)) continue;
    if (seen.has(slug)) continue;
    seen.add(slug);

    const linkMatch = block.match(/href="([^"]+)"\s+class="instant-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    const rawTitle = linkMatch ? linkMatch[2].replace(/<[^>]+>/g, "") : slug.replace(/-/g, " ");
    const title = decodeHtmlEntities(rawTitle) || slug;
    const pagePath = linkMatch ? linkMatch[1].trim() : `/ru/instant/${slug}/`;
    const pageUrl = pagePath.startsWith("http") ? pagePath : `${MYINSTANTS_BASE}${pagePath}`;

    const colorMatch = block.match(/background-color:\s*(#[0-9a-fA-F]{6})/i);
    const color = colorMatch ? colorMatch[1].toUpperCase() : "#E85D2F";

    items.push({
      id: slug,
      slug,
      title,
      soundUrl,
      pageUrl,
      color,
      region,
      moods: classifyMoodsFromTitle(title, slug),
      source: "third_party_sfx_catalog",
    });
  }

  return items;
}

function buildMyInstantsUrl(region: MemeRegion, page: number, query: string): string {
  const safePage = Math.max(1, Math.min(30, Math.floor(page || 1)));
  if (query.trim()) {
    const url = new URL(`${MYINSTANTS_BASE}/ru/search/`);
    url.searchParams.set("name", query.trim());
    if (safePage > 1) url.searchParams.set("page", String(safePage));
    return url.toString();
  }
  const path =
    region === "all"
      ? "/ru/trending/"
      : region === "uk"
        ? "/ru/index/gb/"
        : `/ru/index/${region}/`;
  const url = new URL(`${MYINSTANTS_BASE}${path}`);
  if (safePage > 1) url.searchParams.set("page", String(safePage));
  return url.toString();
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "ru,en;q=0.9,uz;q=0.8",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`MyInstants HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function browseOrSearchMemes(params: {
  query?: string;
  region?: string;
  page?: number;
  mood?: string;
  limit?: number;
}): Promise<MemeListResponse> {
  const region = normalizeMemeRegion(params.region);
  const page = Math.max(1, Math.min(30, Math.floor(params.page || 1)));
  const rawQuery = (params.query || "").trim();
  const mood = resolveMemeMood(params.mood);

  // 1) Faqat OvozLab Original SFX katalogi (100% o'zimizniki, CC0, oflayn tezkor!)
  if (region === "ovozlab") {
    const matched = searchOvozLabSfx(rawQuery, mood).map(sfxToMemeItem);
    const limit = params.limit ? Math.max(1, Math.min(100, params.limit)) : matched.length;
    return {
      items: matched.slice(0, limit),
      region: "ovozlab",
      page: 1,
      query: rawQuery,
      mood,
      hasMore: false,
      source: "ovozlab_original_sfx",
      sourceUrl: "",
    };
  }

  const moodMeta = mood ? MOOD_BY_ID.get(mood) : undefined;
  const effectiveQuery = rawQuery || (moodMeta ? moodMeta.queries[0] : "");
  const cacheKey = `${region}|${page}|${effectiveQuery.toLowerCase()}|${mood || ""}`;
  const now = Date.now();
  const cached = listCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    const limit = params.limit ? Math.max(1, Math.min(100, params.limit)) : cached.data.items.length;
    return { ...cached.data, items: cached.data.items.slice(0, limit) };
  }

  const sourceUrl = buildMyInstantsUrl(region, page, effectiveQuery);
  const html = await fetchHtml(sourceUrl);
  let items = parseMyInstantsHtml(html, region);

  // Qidiruv yoki mood bo'yicha mos OvozLab Original SFX larni tepaga qo'shamiz (1-sahifada)
  if (page === 1 && (rawQuery || mood)) {
    const originals = searchOvozLabSfx(rawQuery, mood).map(sfxToMemeItem);
    if (originals.length > 0) {
      const seenSlugs = new Set(originals.map((o) => o.slug));
      items = [...originals, ...items.filter((x) => !seenSlugs.has(x.slug))];
    }
  }

  // Mood tanlanganda, 1-query kam qaytarsa boshqa kalit so'zlardan ham to'ldiramiz
  if (!rawQuery && moodMeta && page === 1 && items.length < 12) {
    const seen = new Set(items.map((x) => x.slug));
    for (const q of moodMeta.queries.slice(1, 3)) {
      try {
        const extraHtml = await fetchHtml(buildMyInstantsUrl(region, 1, q));
        for (const it of parseMyInstantsHtml(extraHtml, region)) {
          if (!seen.has(it.slug)) {
            seen.add(it.slug);
            items.push(it);
          }
        }
      } catch {
        // best effort
      }
    }
  }

  const hasMore = /rel="next"|page=\d+[^>]*>\s*(?:Следующая|Next|»)/i.test(html) || items.length >= 30;
  const hasOriginals = items.some((x) => x.source === "ovozlab_original_sfx");
  const data: MemeListResponse = {
    items,
    region,
    page,
    query: rawQuery,
    mood,
    hasMore,
    source: hasOriginals ? "mixed" : "third_party_sfx_catalog",
    sourceUrl,
  };

  if (listCache.size > 120) {
    const oldest = listCache.keys().next().value;
    if (oldest) listCache.delete(oldest);
  }
  listCache.set(cacheKey, {
    expiresAt: now + (effectiveQuery ? SEARCH_CACHE_TTL_MS : LIST_CACHE_TTL_MS),
    data,
  });

  const limit = params.limit ? Math.max(1, Math.min(100, params.limit)) : items.length;
  return { ...data, items: items.slice(0, limit) };
}

function scoreMemeMatch(item: MemeItem, query: string): number {
  const q = query.trim().toLowerCase();
  const title = item.title.toLowerCase();
  const slug = item.slug.toLowerCase().replace(/-/g, " ");
  let score = 0;
  if (title === q || slug === q) score += 100;
  else if (title.startsWith(q)) score += 65;
  else if (title.includes(q)) score += 45;
  else if (slug.includes(q)) score += 30;

  const tokens = q.split(/\s+/).filter(Boolean);
  const hits = tokens.filter((t) => title.includes(t) || slug.includes(t)).length;
  if (tokens.length > 0) score += Math.round((hits / tokens.length) * 35);
  // Qisqa, mashhur effekt nomlari odatda asl memga to'g'ri keladi
  if (title.length <= 28) score += 8;
  if (/remix|earrape|bass boost|loud|10 hours|slowed|reverb/i.test(title) && !/earrape|loud|remix/i.test(q)) {
    score -= 25;
  }
  return score;
}

export async function resolveMemeForQuery(
  rawQuery: string,
  options?: { region?: string; autoIndex?: number; usedSlugs?: Set<string> }
): Promise<{ item: MemeItem; autoSelected: boolean }> {
  const trimmed = rawQuery.trim();
  const region = normalizeMemeRegion(options?.region);
  const autoIdx = options?.autoIndex ?? 0;

  // 0) Avval OvozLab Original SFX (100% o'zimizniki, CC0, oflayn tezkor: whoosh, boom, riser, pop, ding...)
  if (isValidOvozLabSfxUrl(trimmed)) {
    const id = trimmed.replace(/^ovozlab:\/\//i, "");
    const spec = findOvozLabSfx(id);
    if (!spec) throw new Error(`OvozLab SFX topilmadi: ${id}`);
    return { item: sfxToMemeItem(spec), autoSelected: false };
  }
  const ovzMatch = findOvozLabSfx(trimmed);
  if (ovzMatch) {
    return { item: sfxToMemeItem(ovzMatch), autoSelected: false };
  }

  // 1) To'g'ridan-to'g'ri MyInstants MP3 URL
  if (isValidMyInstantsSoundUrl(trimmed)) {
    const slug = trimmed.split("/").pop()?.replace(/\.mp3$/i, "") || "meme";
    return {
      item: {
        id: slug,
        slug,
        title: slug.replace(/[-_]+/g, " "),
        soundUrl: trimmed,
        pageUrl: `${MYINSTANTS_BASE}/ru/index/${region}/`,
        color: "#E85D2F",
        region,
        moods: classifyMoodsFromTitle(slug, slug),
        source: "third_party_sfx_catalog",
      },
      autoSelected: false,
    };
  }

  // 2) "auto" yoki mood kaliti ("shok", "kulgi", "fail", "drama", ...)
  const isPureAuto = /^(?:auto|mos|avto|random)$/i.test(trimmed);
  const moodId = isPureAuto ? "shock" : resolveMemeMood(trimmed);
  const isMoodOnly = isPureAuto || (/^auto[:\s-]/i.test(trimmed) && Boolean(moodId)) || Boolean(moodId && trimmed.split(/\s+/).length <= 2);

  if (isMoodOnly && moodId) {
    const meta = MOOD_BY_ID.get(moodId)!;
    const candidateQuery = meta.queries[autoIdx % meta.queries.length];
    const search = await browseOrSearchMemes({ query: candidateQuery, region, page: 1, limit: 15 });
    const sorted = [...search.items].sort((a, b) => scoreMemeMatch(b, candidateQuery) - scoreMemeMatch(a, candidateQuery));
    const pick =
      sorted.find((x) => !options?.usedSlugs?.has(x.slug)) ||
      sorted[0] ||
      (await browseOrSearchMemes({ region, page: 1, limit: 10 })).items[autoIdx % 10];
    if (!pick) throw new Error(`"${trimmed}" uchun mem topilmadi.`);
    return { item: pick, autoSelected: true };
  }

  // 3) Aniq mem qidirish (masalan: "vine boom", "bruh", "sad violin")
  const search = await browseOrSearchMemes({ query: trimmed, region, page: 1, limit: 25 });
  let candidates = search.items;
  if (candidates.length === 0) {
    // US trend ro'yxatidan fallback
    const trending = await browseOrSearchMemes({ region, page: 1, limit: 40 });
    candidates = trending.items.filter((x) => scoreMemeMatch(x, trimmed) >= 20);
  }
  if (candidates.length === 0) {
    throw new Error(`MyInstants'da "${trimmed}" memi topilmadi.`);
  }
  const ranked = [...candidates].sort((a, b) => scoreMemeMatch(b, trimmed) - scoreMemeMatch(a, trimmed));
  return { item: ranked[0], autoSelected: false };
}

export interface MemeSuggestion {
  sentenceIndex: number;
  sentence: string;
  mood: MemeMoodId;
  moodLabelUz: string;
  reasonUz: string;
  suggestedTag: string;
  meme: MemeItem;
}

/**
 * Matn mazmuni va tinish belgilariga qarab mos mem joylarini topadi.
 */
export async function suggestMemesForText(
  text: string,
  maxMemes = 3,
  region = "us"
): Promise<MemeSuggestion[]> {
  const clean = text.trim();
  if (!clean) return [];
  const cap = Math.max(1, Math.min(6, maxMemes));
  const sentences = clean
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  if (sentences.length === 0) return [];

  const pickedMoods: Array<{ index: number; sentence: string; mood: MemeMoodId; reasonUz: string }> = [];
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    for (const meta of MEME_MOODS) {
      if (meta.scriptPatterns.some((rx) => rx.test(s))) {
        pickedMoods.push({
          index: i,
          sentence: s,
          mood: meta.id,
          reasonUz: `${meta.labelUz} ohangiga mos keldi`,
        });
        break;
      }
    }
  }

  // Agar kalit so'z topilmasa, oxirgi/urg'uli gapga bitta yengil shock/drama mem taklif qilamiz
  if (pickedMoods.length === 0) {
    const lastIdx = sentences.length - 1;
    const isQuestion = /\?/.test(sentences[lastIdx]);
    pickedMoods.push({
      index: lastIdx,
      sentence: sentences[lastIdx],
      mood: isQuestion ? "suspense" : "shock",
      reasonUz: isQuestion ? "Savol / intriga yakuni uchun" : "Gap yakuniga urg‘u berish uchun",
    });
  }

  // Bir tekis taqsimlab `cap` tagacha olamiz
  const chosen = pickedMoods.slice(0, cap);
  const usedSlugs = new Set<string>();
  const out: MemeSuggestion[] = [];
  for (let i = 0; i < chosen.length; i++) {
    const c = chosen[i];
    try {
      const { item } = await resolveMemeForQuery(`auto:${c.mood}`, {
        region,
        autoIndex: i,
        usedSlugs,
      });
      usedSlugs.add(item.slug);
      out.push({
        sentenceIndex: c.index,
        sentence: c.sentence,
        mood: c.mood,
        moodLabelUz: MOOD_BY_ID.get(c.mood)?.labelUz || c.mood,
        reasonUz: c.reasonUz,
        suggestedTag: `[mem: ${item.title}]`,
        meme: item,
      });
    } catch {
      // skip unavailable
    }
  }
  return out;
}

/**
 * Matndagi mos joylarga avtomatik `[mem: ...]` teglarini qo'yadi ("o'zing mos joyiga mem qo'y").
 */
export async function injectAutoMemesIntoText(
  text: string,
  maxMemes = 3,
  region = "us"
): Promise<{ text: string; injected: MemeSuggestion[] }> {
  const suggestions = await suggestMemesForText(text, maxMemes, region);
  if (suggestions.length === 0) return { text, injected: [] };

  const sentences = text
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const byIndex = new Map<number, MemeSuggestion>();
  for (const s of suggestions) byIndex.set(s.sentenceIndex, s);

  const rebuilt = sentences
    .map((sent, idx) => {
      const sug = byIndex.get(idx);
      return sug ? `${sent} [mem: ${sug.meme.title}]` : sent;
    })
    .join(" ");

  return { text: rebuilt, injected: suggestions };
}

export async function fetchMemeMp3Buffer(soundUrl: string, ffmpegPath = "ffmpeg"): Promise<Buffer> {
  if (isValidOvozLabSfxUrl(soundUrl)) {
    const id = soundUrl.replace(/^ovozlab:\/\//i, "");
    const spec = findOvozLabSfx(id);
    if (!spec) throw new Error(`OvozLab SFX topilmadi: ${id}`);
    return renderOvozLabSfxMp3(spec, ffmpegPath);
  }
  if (!isValidMyInstantsSoundUrl(soundUrl)) {
    throw new Error("Noto‘g‘ri mem manzili.");
  }

  const cached = audioCache.get(soundUrl);
  if (cached) {
    cached.ts = Date.now();
    return cached.buffer;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(soundUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        Referer: `${MYINSTANTS_BASE}/`,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Mem audio yuklanmadi (HTTP ${res.status})`);
    }
    const contentLen = Number(res.headers.get("content-length") || 0);
    if (contentLen > MAX_MEME_BYTES) {
      throw new Error("Mem audio fayli juda katta (>3 MB).");
    }
    const arr = await res.arrayBuffer();
    if (arr.byteLength > MAX_MEME_BYTES) {
      throw new Error("Mem audio fayli juda katta (>3 MB).");
    }
    if (arr.byteLength < 256) {
      throw new Error("Mem audio fayli bo‘sh.");
    }
    const buffer = Buffer.from(arr);

    // LRU cap (Render 512MB RAM uchun xavfsiz!)
    while (
      audioCache.size >= MAX_AUDIO_CACHE_ITEMS ||
      audioCacheBytes + buffer.length > MAX_AUDIO_CACHE_BYTES
    ) {
      let oldestKey: string | null = null;
      let oldestTs = Infinity;
      for (const [k, v] of audioCache) {
        if (v.ts < oldestTs) {
          oldestTs = v.ts;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const removed = audioCache.get(oldestKey);
      audioCache.delete(oldestKey);
      if (removed) audioCacheBytes -= removed.bytes;
    }

    audioCache.set(soundUrl, { buffer, bytes: buffer.length, ts: Date.now() });
    audioCacheBytes += buffer.length;
    return buffer;
  } finally {
    clearTimeout(timer);
  }
}

const MEME_TAG_REGEX = /\[(?:mem|meme|sfx)\s*:\s*([^\]]{1,120})\]/gi;

export function hasMemeTags(text: string): boolean {
  MEME_TAG_REGEX.lastIndex = 0;
  return MEME_TAG_REGEX.test(text);
}

export type MixedSegmentInput =
  | { type: "speech"; text: string; voiceId?: string; emotion?: EmotionKey; pauseAfterMs?: number }
  | { type: "meme"; query: string; maxDurationSec?: number; pauseAfterMs?: number };

export function parseInlineMemeSegments(text: string): MixedSegmentInput[] {
  const out: MixedSegmentInput[] = [];
  let lastIndex = 0;
  MEME_TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MEME_TAG_REGEX.exec(text)) !== null) {
    const before = text.slice(lastIndex, match.index).trim();
    if (before) out.push({ type: "speech", text: before, pauseAfterMs: 120 });
    const q = match[1].trim();
    if (q) out.push({ type: "meme", query: q, pauseAfterMs: 160 });
    lastIndex = match.index + match[0].length;
  }
  const tail = text.slice(lastIndex).trim();
  if (tail) out.push({ type: "speech", text: tail, pauseAfterMs: 0 });
  return out;
}

async function prepareMemeWav(
  mp3Buffer: Buffer,
  ffmpegPath: string,
  maxDurationSec: number | undefined,
  volumeDb: number
): Promise<{ buffer: Buffer; durationMs: number }> {
  const dir = await mkdtemp(join(tmpdir(), "ovozlab-meme-"));
  const inPath = join(dir, "meme.mp3");
  const outPath = join(dir, "meme.wav");
  try {
    await writeFile(inPath, mp3Buffer);
    // Default = to'liq mem (kesilmaydi); xavfsizlik limiti 60s. Faqat aniq maxDurationSec berilsa kesiladi.
    const trimSec =
      typeof maxDurationSec === "number" && maxDurationSec > 0
        ? Math.max(0.5, Math.min(60, maxDurationSec))
        : 60;
    const safeVol = Math.max(-12, Math.min(3, volumeDb || -2.5));
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-i",
        inPath,
        "-t",
        trimSec.toFixed(2),
        "-af",
        `afade=t=in:st=0:d=0.012,areverse,afade=t=in:st=0:d=0.04,areverse,volume=${safeVol}dB,alimiter=limit=0.82:attack=3:release=80:level=disabled`,
        "-ar",
        "24000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { timeout: 30_000, windowsHide: true }
    );
    const wav = await readFile(outPath);
    let durationMs = 0;
    if (wav.length >= 44 && wav.toString("ascii", 0, 4) === "RIFF") {
      let off = 12;
      let br = 0;
      let ds = 0;
      while (off + 8 <= wav.length) {
        const id = wav.toString("ascii", off, off + 4);
        const sz = wav.readUInt32LE(off + 4);
        if (id === "fmt " && sz >= 16) br = wav.readUInt32LE(off + 16);
        if (id === "data") {
          ds = Math.min(sz, wav.length - off - 8);
          break;
        }
        off += 8 + sz + (sz & 1);
      }
      if (br > 0) durationMs = Math.round((ds / br) * 1000);
    }
    return { buffer: wav, durationMs };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export interface SynthesizeWithMemesResult {
  audioBuffer: Buffer;
  format: AudioFormat;
  mimeType: string;
  durationMs: number;
  normalizedText: string;
  charCount: number;
  chunkCount: number;
  providerUsed: ResolvedProviderId;
  providersUsed: ResolvedProviderId[];
  modelUsed: string;
  voiceId: string;
  voiceName: string;
  fallbackUsed: boolean;
  cacheKey: string;
  usedMemes: UsedMemeInfo[];
}

export async function synthesizeWithMemes(params: {
  segments: MixedSegmentInput[];
  defaultVoiceId: string;
  provider?: "auto" | "gapiring" | "hf_space" | "elevenlabs";
  model?: string;
  emotion?: EmotionKey;
  speed?: number;
  naturalPauses?: boolean;
  normalizeStyle?: "literary" | "conversational";
  format?: AudioFormat;
  normalizeText?: boolean;
  scriptMode?: "auto" | "latin" | "cyrillic";
  pauseScale?: number;
  customRules?: PronunciationRule[];
  region?: string;
  maxMemeSec?: number;
  memeVolumeDb?: number;
  config: ProviderConfig;
  availableVoices: VoiceInfo[];
}): Promise<SynthesizeWithMemesResult> {
  const format: AudioFormat = params.format ?? "mp3";
  const audioSegments: AudioSegmentBuffer[] = [];
  const usedMemes: UsedMemeInfo[] = [];
  const usedSlugs = new Set<string>();
  const providersUsed: ResolvedProviderId[] = [];
  const textParts: string[] = [];

  let charCount = 0;
  let chunkCount = 0;
  let lastProvider: ResolvedProviderId = "gapiring";
  let lastModel = "gapiring-v2-large";
  let lastVoiceId = params.defaultVoiceId;
  let lastVoiceName = "OvozLab + Memlar";
  let autoIdx = 0;

  const ffmpegPath = params.config.ffmpegPath || "ffmpeg";

  for (let i = 0; i < params.segments.length; i++) {
    const seg = params.segments[i];
    const isLast = i === params.segments.length - 1;
    const pauseAfterMs = isLast ? 0 : Math.max(0, Math.min(2000, seg.pauseAfterMs ?? 140));

    if (seg.type === "speech") {
      const t = seg.text.trim();
      if (!t) continue;
      const part = await synthesizeSpeech(
        {
          text: t,
          voiceId: seg.voiceId || params.defaultVoiceId,
          provider: params.provider,
          model: params.model,
          emotion: seg.emotion ?? params.emotion,
          speed: params.speed,
          naturalPauses: params.naturalPauses,
          normalizeStyle: params.normalizeStyle,
          format: "wav",
          normalizeText: params.normalizeText,
          scriptMode: params.scriptMode,
          pauseScale: params.pauseScale,
          customRules: params.customRules,
        },
        params.config,
        params.availableVoices
      );
      charCount += part.charCount;
      chunkCount += part.chunkCount;
      lastProvider = part.providerUsed;
      lastModel = part.modelUsed;
      lastVoiceId = part.voiceId;
      lastVoiceName = part.voiceName;
      if (!providersUsed.includes(part.providerUsed)) providersUsed.push(part.providerUsed);
      textParts.push(part.normalizedText);
      audioSegments.push({ buffer: part.audioBuffer, ext: "wav", pauseAfterMs });
    } else {
      const { item, autoSelected } = await resolveMemeForQuery(seg.query, {
        region: params.region,
        autoIndex: autoIdx++,
        usedSlugs,
      });
      usedSlugs.add(item.slug);
      let memeWav: { buffer: Buffer; durationMs: number };
      if (isValidOvozLabSfxUrl(item.soundUrl)) {
        const spec = findOvozLabSfx(item.id);
        if (!spec) throw new Error(`OvozLab SFX topilmadi: ${item.id}`);
        memeWav = await renderOvozLabSfxWav(spec, ffmpegPath);
      } else {
        const mp3Buf = await fetchMemeMp3Buffer(item.soundUrl, ffmpegPath);
        memeWav = await prepareMemeWav(
          mp3Buf,
          ffmpegPath,
          seg.maxDurationSec ?? params.maxMemeSec,
          params.memeVolumeDb ?? -2.5
        );
      }
      usedMemes.push({
        query: seg.query,
        title: item.title,
        slug: item.slug,
        soundUrl: item.soundUrl,
        pageUrl: item.pageUrl,
        moods: item.moods,
        positionIndex: i,
        durationMs: memeWav.durationMs,
        autoSelected,
        source: item.source,
        license: item.license,
      });
      textParts.push(`[mem: ${item.title}]`);
      audioSegments.push({ buffer: memeWav.buffer, ext: "wav", pauseAfterMs });
    }
  }

  if (audioSegments.length === 0) {
    throw new Error("Audio yaratish uchun matn yoki mem topilmadi.");
  }

  const hasDrama =
    Boolean(params.emotion && DRAMA_EMOTIONS.has(params.emotion)) ||
    params.segments.some((s) => s.type === "speech" && s.emotion && DRAMA_EMOTIONS.has(s.emotion));
  const mastered = await stitchAndMasterAudio(
    audioSegments,
    format,
    ffmpegPath,
    hasDrama ? "drama" : "standard"
  );

  const normalizedText = textParts.join(" ");
  const modelUsed =
    usedMemes.length > 0 ? `${lastModel} + memlar(${usedMemes.length})` : lastModel;

  return {
    audioBuffer: mastered.buffer,
    format,
    mimeType: FORMAT_META[format].mimeType,
    durationMs: mastered.durationMs,
    normalizedText,
    charCount,
    chunkCount,
    providerUsed: lastProvider,
    providersUsed: providersUsed.length > 0 ? providersUsed : [lastProvider],
    modelUsed,
    voiceId: lastVoiceId,
    voiceName: usedMemes.length > 0 ? `${lastVoiceName} + ${usedMemes.length} mem` : lastVoiceName,
    fallbackUsed: false,
    cacheKey: `meme-${randomUUID()}`,
    usedMemes,
  };
}

export interface TimelineEventInput {
  startSec: number;
  type?: "meme" | "speech";
  query?: string;
  text?: string;
  voiceId?: string;
  emotion?: EmotionKey;
  maxDurationSec?: number;
  volumeDb?: number;
}

export interface PlacedTimelineEvent {
  startSec: number;
  type: "meme" | "speech";
  title: string;
  durationMs: number;
  autoSelected?: boolean;
  source?: "ovozlab_original_sfx" | "third_party_sfx_catalog" | "ovozlab_tts";
  license?: string;
}

export interface BuildMemeTimelineResult {
  audioBuffer: Buffer;
  format: AudioFormat;
  mimeType: string;
  durationMs: number;
  placed: PlacedTimelineEvent[];
  modelUsed: string;
}

/**
 * Bir nechta mem (va ixtiyoriy o'zbekcha nutq) ni video taym-kodlari bo'yicha
 * BITTA 00:00 dan boshlanadigan sinxron MP3/WAV/OGG trekka birlashtiradi.
 */
export async function buildMemeTimeline(params: {
  events: TimelineEventInput[];
  totalDurationSec?: number;
  defaultVoiceId?: string;
  emotion?: EmotionKey;
  speed?: number;
  format?: AudioFormat;
  region?: string;
  customRules?: PronunciationRule[];
  config: ProviderConfig;
  availableVoices: VoiceInfo[];
}): Promise<BuildMemeTimelineResult> {
  const format: AudioFormat = params.format ?? "mp3";
  const ffmpegPath = params.config.ffmpegPath || "ffmpeg";
  const sorted = [...params.events]
    .filter((e) => Number.isFinite(e.startSec) && e.startSec >= 0)
    .sort((a, b) => a.startSec - b.startSec)
    .slice(0, 25);

  if (sorted.length === 0) {
    throw new Error("Kamida bitta mem yoki nutq hodisasi (startSec) kerak.");
  }

  const dir = await mkdtemp(join(tmpdir(), "ovozlab-timeline-"));
  try {
    const usedSlugs = new Set<string>();
    const placed: PlacedTimelineEvent[] = [];
    const prepared: Array<{ path: string; delayMs: number }> = [];
    let maxEndMs = 0;
    let autoIdx = 0;

    for (let i = 0; i < sorted.length; i++) {
      const ev = sorted[i];
      const kind: "meme" | "speech" =
        ev.type === "speech" || (!ev.query && Boolean(ev.text?.trim())) ? "speech" : "meme";
      const delayMs = Math.max(0, Math.min(300_000, Math.round(ev.startSec * 1000)));
      const segPath = join(dir, `ev_${i}.wav`);

      if (kind === "speech") {
        const txt = (ev.text || "").trim();
        if (!txt) continue;
        const part = await synthesizeSpeech(
          {
            text: txt,
            voiceId: ev.voiceId || params.defaultVoiceId || "gp-m1-news",
            provider: "auto",
            emotion: ev.emotion ?? params.emotion,
            speed: params.speed ?? 1.0,
            format: "wav",
            customRules: params.customRules,
          },
          params.config,
          params.availableVoices
        );
        await writeFile(segPath, part.audioBuffer);
        prepared.push({ path: segPath, delayMs });
        maxEndMs = Math.max(maxEndMs, delayMs + part.durationMs);
        placed.push({
          startSec: Math.round(delayMs / 100) / 10,
          type: "speech",
          title: txt.slice(0, 60),
          durationMs: part.durationMs,
          source: "ovozlab_tts",
        });
      } else {
        const q = (ev.query || ev.text || "").trim();
        if (!q) continue;
        const { item, autoSelected } = await resolveMemeForQuery(q, {
          region: params.region,
          autoIndex: autoIdx++,
          usedSlugs,
        });
        usedSlugs.add(item.slug);
        let wav: { buffer: Buffer; durationMs: number };
        if (isValidOvozLabSfxUrl(item.soundUrl)) {
          const spec = findOvozLabSfx(item.id);
          if (!spec) throw new Error(`OvozLab SFX topilmadi: ${item.id}`);
          wav = await renderOvozLabSfxWav(spec, ffmpegPath);
        } else {
          const mp3Buf = await fetchMemeMp3Buffer(item.soundUrl, ffmpegPath);
          wav = await prepareMemeWav(
            mp3Buf,
            ffmpegPath,
            ev.maxDurationSec,
            ev.volumeDb ?? -1.5
          );
        }
        await writeFile(segPath, wav.buffer);
        prepared.push({ path: segPath, delayMs });
        maxEndMs = Math.max(maxEndMs, delayMs + wav.durationMs);
        placed.push({
          startSec: Math.round(delayMs / 100) / 10,
          type: "meme",
          title: item.title,
          durationMs: wav.durationMs,
          autoSelected,
          source: item.source,
          license: item.license,
        });
      }
    }

    if (prepared.length === 0) {
      throw new Error("Taym-kodli trek uchun yaroqli element topilmadi.");
    }

    const totalMs = Math.min(
      300_000,
      Math.max(
        500,
        params.totalDurationSec && params.totalDurationSec > 0
          ? Math.round(params.totalDurationSec * 1000)
          : maxEndMs + 250
      )
    );
    const totalSecStr = (totalMs / 1000).toFixed(3);
    const outPath = join(dir, `timeline.${format}`);

    const args: string[] = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-threads",
      "1",
      "-f",
      "lavfi",
      "-i",
      `anullsrc=r=24000:cl=mono:d=${totalSecStr}`,
    ];
    for (const p of prepared) {
      args.push("-i", p.path);
    }

    const filterParts: string[] = [];
    const mixLabels = ["[0:a]"];
    for (let i = 0; i < prepared.length; i++) {
      const idx = i + 1;
      const ms = prepared[i].delayMs;
      filterParts.push(`[${idx}:a]adelay=${ms}:all=1[d${idx}]`);
      mixLabels.push(`[d${idx}]`);
    }
    filterParts.push(
      `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.88:attack=3:release=80:level=disabled[outa]`
    );

    const encArgs =
      format === "wav"
        ? ["-c:a", "pcm_s16le", "-ar", "24000", "-ac", "1"]
        : format === "ogg"
          ? ["-c:a", "libopus", "-b:a", "96k", "-ar", "48000", "-ac", "1"]
          : ["-c:a", "libmp3lame", "-b:a", "192k", "-compression_level", "0", "-ar", "48000", "-ac", "1"];

    args.push("-filter_complex", filterParts.join(";"), "-map", "[outa]", ...encArgs, outPath);
    await execFileAsync(ffmpegPath, args, { timeout: 120_000, windowsHide: true });

    const audioBuffer = await readFile(outPath);
    return {
      audioBuffer,
      format,
      mimeType: FORMAT_META[format].mimeType,
      durationMs: totalMs,
      placed,
      modelUsed: `timeline (${placed.filter((p) => p.type === "meme").length} mem)`,
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
