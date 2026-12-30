import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Download,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { api } from "../api";
import type { GenerationItem, MemeItem, MemeMoodMeta, MemeRegion } from "../types";

interface MemesPageProps {
  onInsertTag: (tag: string) => void;
}

const REGIONS: Array<{ id: MemeRegion; label: string }> = [
  { id: "ovozlab", label: "OvozLab" },
  { id: "us", label: "US Trend" },
  { id: "ru", label: "RU" },
  { id: "all", label: "Global" },
  { id: "tr", label: "TR" },
  { id: "uk", label: "UK" },
];

const QUICK_SEARCHES = [
  "whoosh",
  "boom",
  "riser",
  "pop",
  "ding",
  "glitch",
  "vine boom",
  "bruh",
  "dexter",
  "sad violin",
];

function memeProxyUrl(soundUrl: string, title: string, download = false): string {
  const sp = new URLSearchParams({ url: soundUrl, name: title });
  if (download) sp.set("download", "1");
  return `/api/v1/memes/audio?${sp.toString()}`;
}

export function MemesPage({ onInsertTag }: MemesPageProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [items, setItems] = useState<MemeItem[]>([]);
  const [moods, setMoods] = useState<MemeMoodMeta[]>([]);
  const [region, setRegion] = useState<MemeRegion>("us");
  const [mood, setMood] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [playingSlug, setPlayingSlug] = useState<string | null>(null);
  const [bufferingSlug, setBufferingSlug] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Ko'p memli 1 ta sinxron video trek navbati (Timeline Queue)
  const [queue, setQueue] = useState<Array<{ id: string; item: MemeItem; startSec: string }>>([]);
  const [totalSec, setTotalSec] = useState("");
  const [buildingTrack, setBuildingTrack] = useState(false);
  const [builtTrack, setBuiltTrack] = useState<GenerationItem | null>(null);

  const addToQueue = (item: MemeItem) => {
    setQueue((prev) => {
      const nextStart =
        prev.length === 0 ? "0" : String(Math.round((Number(prev[prev.length - 1].startSec || 0) + 5) * 10) / 10);
      return [...prev, { id: `${item.slug}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, item, startSec: nextStart }];
    });
    setBuiltTrack(null);
  };

  const handleBuildTimeline = async () => {
    if (queue.length === 0 || buildingTrack) return;
    setBuildingTrack(true);
    setError("");
    try {
      const events = queue.map((q) => ({
        startSec: Math.max(0, Number(q.startSec) || 0),
        type: "meme" as const,
        query: q.item.soundUrl,
      }));
      const totalDurationSec = Number(totalSec) > 0 ? Number(totalSec) : undefined;
      const res = await api.buildMemeTimeline({ events, totalDurationSec, format: "mp3", region });
      setBuiltTrack(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trek yaratib bo‘lmadi.");
    } finally {
      setBuildingTrack(false);
    }
  };

  const loadMemes = useCallback(
    async (opts: { q: string; region: MemeRegion; mood: string; page: number; append?: boolean }) => {
      if (opts.append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await api.memes({
          q: opts.q,
          region: opts.region,
          mood: opts.mood || undefined,
          page: opts.page,
          limit: 36,
        });
        setMoods(res.moods || []);
        setHasMore(res.hasMore);
        setPage(res.page);
        setItems((prev) => {
          if (!opts.append) return res.items;
          const seen = new Set(prev.map((x) => x.slug));
          return [...prev, ...res.items.filter((x) => !seen.has(x.slug))];
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Memlarni yuklab bo‘lmadi.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  // Debounced live search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setActiveQuery(searchInput.trim());
    }, 360);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    loadMemes({ q: activeQuery, region, mood, page: 1, append: false });
  }, [activeQuery, region, mood, loadMemes]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
    };
  }, []);

  const togglePlay = (item: MemeItem) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playingSlug === item.slug) {
      audio.pause();
      setPlayingSlug(null);
      setBufferingSlug(null);
      return;
    }

    setBufferingSlug(item.slug);
    setPlayingSlug(null);
    audio.pause();
    audio.src = memeProxyUrl(item.soundUrl, item.title);
    audio
      .play()
      .then(() => {
        setBufferingSlug(null);
        setPlayingSlug(item.slug);
      })
      .catch(() => {
        setBufferingSlug(null);
        setPlayingSlug(null);
        setError(`"${item.title}" ovozini ijro etib bo‘lmadi.`);
      });
  };

  const copyTag = (item: MemeItem) => {
    const tag = `[mem: ${item.title}]`;
    navigator.clipboard?.writeText(tag).catch(() => undefined);
    setCopiedSlug(item.slug);
    window.setTimeout(() => setCopiedSlug((prev) => (prev === item.slug ? null : prev)), 1500);
  };

  const moodLabelMap = new Map(moods.map((m) => [m.id, m.labelUz]));

  return (
    <div className="space-y-6">
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => {
          setPlayingSlug(null);
          setBufferingSlug(null);
        }}
        onError={() => {
          setPlayingSlug(null);
          setBufferingSlug(null);
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full border border-[#E85D2F]/30 bg-[#E85D2F]/10 text-[10.5px] font-mono uppercase tracking-[0.06em] text-[#F5B097]">
            <Volume2 className="h-3 w-3" />
            OvozLab · Memlar katalogi
          </div>
          <h2 className="text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] text-white">
            Memlar & Ovozli effektlar
          </h2>
          <p className="text-[13px] text-zinc-400 max-w-2xl">
            Barcha mashhur mem ovozlarni jonli qidiring va tinglang. Studioga{" "}
            <code className="font-mono text-[#F5B097]">[mem: nom]</code> qilib qo‘shing yoki
            ChatGPT’ga “o‘zing mos joyiga mem qo‘y” deng.
          </p>
        </div>

        <button
          onClick={() => onInsertTag("[mem: auto]")}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#E85D2F] hover:bg-[#f06b3f] text-white text-[12.5px] font-semibold transition cursor-pointer shrink-0 shadow-lg shadow-[#E85D2F]/15"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Studioga [mem: auto]
        </button>
      </div>

      {/* Search & Region Controls */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 pointer-events-none" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setActiveQuery(searchInput.trim());
              }}
              placeholder="Mem qidiring: vine boom, bruh, sad violin, emotional damage, fahh..."
              className="w-full rounded-lg border border-white/[0.08] bg-[#0B0B0C] pl-10 pr-9 py-2.5 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#E85D2F]/50 transition"
            />
            {searchInput && (
              <button
                onClick={() => {
                  setSearchInput("");
                  setActiveQuery("");
                }}
                aria-label="Tozalash"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[#0B0B0C] p-1 rounded-lg border border-white/[0.06] overflow-x-auto shrink-0">
            {REGIONS.map((r) => (
              <button
                key={r.id}
                onClick={() => setRegion(r.id)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono whitespace-nowrap transition cursor-pointer ${
                  region === r.id
                    ? "bg-[#F4F4F5] text-[#09090B] font-semibold"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mood filter strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            onClick={() => setMood("")}
            className={`px-3 py-1 rounded-full border text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
              mood === ""
                ? "border-white/25 bg-white/[0.1] text-white"
                : "border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-white"
            }`}
          >
            Trend (Hammasi)
          </button>
          {moods.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setSearchInput("");
                setActiveQuery("");
                setMood(m.id);
              }}
              className={`px-3 py-1 rounded-full border text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                mood === m.id
                  ? "border-[#E85D2F]/60 bg-[#E85D2F]/15 text-[#F5B097]"
                  : "border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-white"
              }`}
            >
              {m.labelUz}
            </button>
          ))}
        </div>

        {/* Quick popular chips */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-white/[0.05]">
          <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-zinc-600 mr-1">
            Mashhur:
          </span>
          {QUICK_SEARCHES.map((q) => (
            <button
              key={q}
              onClick={() => {
                setMood("");
                setSearchInput(q);
                setActiveQuery(q);
              }}
              className="px-2 py-0.5 rounded border border-white/[0.06] bg-[#0B0B0C] hover:border-white/[0.2] text-[11px] font-mono text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-[12.5px] text-red-200">
          <span>{error}</span>
          <button
            onClick={() => loadMemes({ q: activeQuery, region, mood, page: 1 })}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-red-400/30 bg-red-500/15 hover:bg-red-500/25 text-[11.5px] cursor-pointer shrink-0"
          >
            <RefreshCw className="h-3 w-3" /> Qayta
          </button>
        </div>
      )}

      {/* Results count */}
      {!loading && items.length > 0 && (
        <div className="flex items-center justify-between text-[11.5px] font-mono text-zinc-500">
          <span>
            {items.length} ta mem ko‘rsatilmoqda
            {activeQuery ? ` · “${activeQuery}”` : mood ? ` · ${moodLabelMap.get(mood) || mood}` : ` · ${region.toUpperCase()} trend`}
          </span>
          <span className="hidden sm:inline">Bosing → eshiting · “Studioga” → [mem: ...] qo‘shiladi</span>
        </div>
      )}

      {/* Skeleton Grid */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-white/[0.06] bg-[#111113] p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-white/[0.06] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
                  <div className="h-2.5 w-1/2 rounded bg-white/[0.05]" />
                </div>
              </div>
              <div className="h-8 rounded-lg bg-white/[0.04]" />
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <div className="rounded-xl border border-white/[0.06] bg-[#111113] p-12 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl border border-white/10 bg-white/[0.03] flex items-center justify-center text-zinc-500">
            <Search className="h-5 w-5" />
          </div>
          <div className="text-[14px] font-medium text-white">Hech qanday mem topilmadi</div>
          <p className="text-[12.5px] text-zinc-500">
            Boshqa so‘z bilan qidirib ko‘ring (masalan: <code className="font-mono text-zinc-300">vine boom</code>,{" "}
            <code className="font-mono text-zinc-300">bruh</code>,{" "}
            <code className="font-mono text-zinc-300">sad violin</code>).
          </p>
        </div>
      )}

      {/* Soundboard Grid */}
      {!loading && items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {items.map((item) => {
            const isPlaying = playingSlug === item.slug;
            const isBuffering = bufferingSlug === item.slug;
            const isCopied = copiedSlug === item.slug;
            const primaryMood = item.moods[0];
            const accent = item.color || "#E85D2F";

            return (
              <div
                key={item.slug}
                className={`group rounded-xl border bg-[#111113] p-4 flex flex-col justify-between gap-3.5 transition-all duration-200 ${
                  isPlaying
                    ? "border-[#E85D2F]/60 bg-[#151518] shadow-lg shadow-[#E85D2F]/10"
                    : "border-white/[0.07] hover:border-white/[0.16] hover:bg-[#141417]"
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Tactile Meme Pad Button */}
                  <button
                    onClick={() => togglePlay(item)}
                    aria-label={isPlaying ? "To‘xtatish" : `${item.title} eshitish`}
                    style={{
                      backgroundColor: accent === "#000000" ? "#27272A" : accent,
                      boxShadow: isPlaying
                        ? `0 0 0 4px rgba(232,93,47,0.22), 0 6px 20px -4px ${accent}`
                        : `0 6px 14px -6px ${accent}`,
                    }}
                    className="relative h-11 w-11 shrink-0 rounded-full flex items-center justify-center text-white border border-white/25 transition-transform duration-150 group-hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    {isBuffering ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <h3
                      className="text-[13px] font-semibold text-white leading-snug line-clamp-2"
                      title={item.title}
                    >
                      {item.title}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      {item.source === "ovozlab_original_sfx" && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9.5px] font-mono text-emerald-300">
                          OvozLab · CC0
                        </span>
                      )}
                      {primaryMood && (
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.06] text-[10px] font-mono text-zinc-400">
                          {moodLabelMap.get(primaryMood) || primaryMood}
                        </span>
                      )}
                      {isPlaying && (
                        <span className="inline-flex items-end gap-[2px] h-3 px-1">
                          {[0.5, 1, 0.7, 0.9].map((h, idx) => (
                            <span
                              key={idx}
                              className="w-[2px] rounded-full bg-[#E85D2F] animate-bar-dance"
                              style={{
                                height: `${Math.round(h * 11)}px`,
                                animationDelay: `${idx * 0.12}s`,
                              }}
                            />
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Strip */}
                <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.05]">
                  <button
                    onClick={() => addToQueue(item)}
                    title="Taym-kodli 1 ta trek navbatiga qo‘shish"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#E85D2F]/15 hover:bg-[#E85D2F] border border-[#E85D2F]/30 text-[11px] font-medium text-[#F5B097] hover:text-white transition cursor-pointer"
                  >
                    <Layers className="h-3 w-3" />
                    Trekka
                  </button>
                  <button
                    onClick={() => onInsertTag(`[mem: ${item.title}]`)}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition cursor-pointer"
                    title="Studioga [mem: ...] qo‘shish"
                  >
                    <Plus className="h-3 w-3" />
                    Studio
                  </button>
                  <button
                    onClick={() => copyTag(item)}
                    title={`Nusxalash: [mem: ${item.title}]`}
                    className="p-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-zinc-400 hover:text-white transition cursor-pointer"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <a
                    href={memeProxyUrl(item.soundUrl, item.title, true)}
                    download
                    title="MP3 yuklab olish"
                    className="p-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-zinc-400 hover:text-white transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Load More */}
      {!loading && hasMore && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() =>
              loadMemes({ q: activeQuery, region, mood, page: page + 1, append: true })
            }
            disabled={loadingMore}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg border border-white/[0.1] bg-[#111113] hover:bg-white/[0.06] text-[12.5px] font-medium text-zinc-200 transition cursor-pointer disabled:opacity-50"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Yuklanmoqda...
              </>
            ) : (
              <>Yana memlar yuklash (sahifa {page + 1})</>
            )}
          </button>
        </div>
      )}
      {/* Multi-Meme Timeline Builder Panel */}
      {queue.length > 0 && (
        <div className="sticky bottom-[76px] lg:bottom-4 z-30 rounded-xl border border-[#E85D2F]/40 bg-[#111114]/95 backdrop-blur-md shadow-2xl shadow-black/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
              <Layers className="h-4 w-4 text-[#E85D2F]" />
              <span>Bitta video trek ({queue.length} ta mem)</span>
              <span className="hidden sm:inline text-[11px] font-normal text-zinc-400">
                — soniyasini yozib, 1 ta MP3 qilib yukla (00:00 dan tushadi)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
                <Clock className="h-3 w-3" />
                Video (s):
                <input
                  type="number"
                  min={1}
                  max={300}
                  step={0.5}
                  value={totalSec}
                  onChange={(e) => setTotalSec(e.target.value)}
                  placeholder="avto"
                  className="w-16 rounded border border-white/[0.1] bg-[#0B0B0C] px-1.5 py-0.5 text-[11px] text-white focus:outline-none focus:border-[#E85D2F]/50"
                />
              </label>
              <button
                onClick={() => {
                  setQueue([]);
                  setBuiltTrack(null);
                }}
                className="p-1.5 rounded-md text-zinc-500 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                title="Hammasini tozalash"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
            {queue.map((q) => (
              <div
                key={q.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#0B0B0C] pl-2 pr-1 py-1 text-[11.5px]"
              >
                <input
                  type="number"
                  min={0}
                  max={300}
                  step={0.1}
                  value={q.startSec}
                  onChange={(e) =>
                    setQueue((prev) =>
                      prev.map((x) => (x.id === q.id ? { ...x, startSec: e.target.value } : x))
                    )
                  }
                  className="w-14 rounded bg-white/[0.05] border border-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-[#F5B097] tabular-nums focus:outline-none focus:border-[#E85D2F]/60"
                  title="Boshlanish vaqti (sekund)"
                />
                <span className="text-[10px] font-mono text-zinc-600">s</span>
                <span className="max-w-[140px] truncate text-zinc-200">{q.item.title}</span>
                <button
                  onClick={() => setQueue((prev) => prev.filter((x) => x.id !== q.id))}
                  className="p-0.5 text-zinc-600 hover:text-red-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
            <div className="flex items-center gap-2">
              <button
                onClick={handleBuildTimeline}
                disabled={buildingTrack}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E85D2F] hover:bg-[#f06b3f] text-white text-[12px] font-semibold cursor-pointer transition disabled:opacity-50"
              >
                {buildingTrack ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Birlashtirilmoqda...
                  </>
                ) : (
                  <>
                    <Layers className="h-3.5 w-3.5" />
                    1 ta MP3 trek yaratish
                  </>
                )}
              </button>
              <button
                onClick={() =>
                  onInsertTag(queue.map((q) => `[mem: ${q.item.title}]`).join(" "))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-[12px] text-zinc-200 cursor-pointer transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Studioga hammasi
              </button>
            </div>

            {builtTrack && (
              <div className="flex items-center gap-2">
                <audio controls src={builtTrack.audioUrl} className="h-8 max-w-[200px]" />
                <a
                  href={`${builtTrack.audioUrl}${builtTrack.audioUrl.includes("?") ? "&" : "?"}download=1`}
                  download
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F4F5] hover:bg-white text-[#09090B] text-[11.5px] font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  MP3 yuklash
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
