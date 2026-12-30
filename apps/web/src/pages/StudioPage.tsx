import { useEffect, useRef, useState } from "react";
import {
  Check,
  Eye,
  Languages,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { api, quickCyrToLat } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import type {
  AudioFormat,
  AudioTagItem,
  GenerationItem,
  NormalizeResult,
  ProviderId,
  ProviderStatus,
  VoiceInfo,
} from "../types";

const COMPLEX_SAMPLE =
  "[iliq] Assalomu alaykum! 2026-yil 29-dekabr soat 15:30 da O‘zR bo‘ylab $1,250.50 qiymatdagi loyihamiz ishga tushdi. [pauza: 0.7s] Natijalar 50% tezroq bo‘lishi kutilmoqda; biroq, avval sinovdan o‘tkazamiz!";

interface StudioPageProps {
  voices: VoiceInfo[];
  providers: ProviderStatus[];
  audioTags: AudioTagItem[];
  onGenerated: (item: GenerationItem) => void;
  latestAudio: GenerationItem | null;
  requestedVoiceId?: string | null;
  onRequestedVoiceConsumed?: () => void;
  requestedSnippet?: string | null;
  onRequestedSnippetConsumed?: () => void;
  onOpenMemes?: () => void;
}

export function StudioPage({
  voices,
  providers,
  audioTags,
  onGenerated,
  latestAudio,
  requestedVoiceId,
  onRequestedVoiceConsumed,
  requestedSnippet,
  onRequestedSnippetConsumed,
  onOpenMemes,
}: StudioPageProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState(
    "Assalomu alaykum! Men OvozLab — o‘zbek tilida tiniq, ravon va tabiiy gapiruvchi ovoz studiyasiman."
  );
  const [undoText, setUndoText] = useState<string | null>(null);
  const [voiceId, setVoiceId] = useState<string>(voices[0]?.id || "gp-m1-news");
  const [catalog, setCatalog] = useState<"gapiring_uz" | "navoiy_uz">("gapiring_uz");
  const [genderFilter, setGenderFilter] = useState<"all" | "female" | "male">("all");
  const [provider, setProvider] = useState<ProviderId>("auto");
  const [model, setModel] = useState("eleven_v4");
  const [emotion, setEmotion] = useState("neutral");
  const [speed, setSpeed] = useState(1.0);
  const [naturalPauses, setNaturalPauses] = useState(false);
  const [normalizeStyle, setNormalizeStyle] = useState<"literary" | "conversational">("literary");
  const [pauseScale, setPauseScale] = useState(1.0);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [scriptMode, setScriptMode] = useState<"auto" | "latin" | "cyrillic">("auto");
  const [normalizeText, setNormalizeText] = useState(true);

  const [loading, setLoading] = useState(false);
  const [autoMemes, setAutoMemes] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<NormalizeResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!requestedVoiceId) return;
    const target = voices.find((v) => v.id === requestedVoiceId);
    if (target) {
      const nextCatalog = target.provider === "hf_space" ? "navoiy_uz" : "gapiring_uz";
      setCatalog(nextCatalog);
      setVoiceId(target.id);
      setProvider("auto");
      setEmotion(nextCatalog === "gapiring_uz" ? "neutral" : "warm");
    }
    onRequestedVoiceConsumed?.();
  }, [requestedVoiceId, voices, onRequestedVoiceConsumed]);

  useEffect(() => {
    if (!requestedSnippet) return;
    setText((prev) => {
      const trimmed = prev.trimEnd();
      if (!trimmed) return requestedSnippet;
      return `${trimmed} ${requestedSnippet} `;
    });
    onRequestedSnippetConsumed?.();
  }, [requestedSnippet, onRequestedSnippetConsumed]);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setElapsedSec((performance.now() - start) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [loading]);

  const filteredVoices = voices.filter((v) => {
    if (catalog === "navoiy_uz") {
      if (v.provider !== "hf_space") return false;
    } else {
      if (v.provider !== "gapiring") return false;
    }
    return genderFilter === "all" ? true : v.gender === genderFilter;
  });
  const selectedVoice = voices.find((v) => v.id === voiceId) ?? filteredVoices[0] ?? voices[0];

  const switchCatalog = (next: "gapiring_uz" | "navoiy_uz") => {
    setCatalog(next);
    const first = voices.find((v) =>
      next === "navoiy_uz" ? v.provider === "hf_space" : v.provider === "gapiring"
    );
    if (first) setVoiceId(first.id);
    setProvider("auto");
    setNormalizeText(true);
    setEmotion(next === "gapiring_uz" ? "neutral" : "warm");
  };

  const replaceTextWithUndo = (nextText: string) => {
    if (nextText === text) return;
    setUndoText(text);
    setText(nextText);
  };

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => (prev.endsWith(" ") || !prev ? `${prev}${snippet}` : `${prev} ${snippet}`));
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const isTag = snippet.startsWith("[");
    const prefix = isTag && before && !/\s$/.test(before) ? " " : "";
    const suffix = isTag && after && !/^\s/.test(after) ? " " : "";
    const next = `${before}${prefix}${snippet}${suffix}${after}`;
    setText(next);
    const nextPos = before.length + prefix.length + snippet.length + suffix.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handlePreview = async () => {
    if (!text.trim()) return;
    setPreviewLoading(true);
    setError("");
    try {
      const res = await api.normalize(text, scriptMode, pauseScale);
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tekshirish xatosi");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (!text.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      const hasInlineMem = /\[(?:mem|meme|sfx)\s*:/i.test(text);
      const item =
        autoMemes && !hasInlineMem
          ? await api.synthesizeWithMemes({
              text,
              voiceId: selectedVoice?.id || voiceId,
              provider,
              emotion,
              speed,
              format,
              autoPlace: true,
              maxMemes: 3,
              maxMemeSec: 4.0,
            })
          : await api.synthesize({
              text,
              voiceId: selectedVoice?.id || voiceId,
              provider,
              model:
                provider === "elevenlabs" || selectedVoice?.provider === "elevenlabs"
                  ? model
                  : undefined,
              emotion,
              speed,
              naturalPauses: catalog === "gapiring_uz" ? naturalPauses : undefined,
              normalizeStyle: catalog === "gapiring_uz" ? normalizeStyle : undefined,
              format,
              normalizeText,
              scriptMode,
              pauseScale,
            });
      onGenerated(item);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sintez xatosi");
    } finally {
      setLoading(false);
    }
  };

  const hasGp = providers.some((p) => p.id === "gapiring" && p.configured);
  const hasHf = providers.some((p) => p.id === "hf_space" && p.configured);
  const hasEl = providers.some((p) => p.id === "elevenlabs" && p.configured);
  const estSec = Math.max(1, Math.round(text.length / 13.5));
  const activeReady = catalog === "gapiring_uz" ? hasGp : hasHf;

  return (
    <div className="flex flex-col min-h-screen lg:h-screen">
      {/* Studio Top Bar */}
      <header className="h-14 shrink-0 px-5 sm:px-6 border-b border-white/[0.06] flex items-center justify-between gap-4 bg-[#0B0B0C]">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-white truncate">
            Speech Studio
          </h1>
          <span className="hidden sm:inline text-zinc-700">/</span>
          <span className="hidden sm:inline text-[11px] font-mono uppercase tracking-[0.06em] text-zinc-400">
            {catalog === "gapiring_uz" ? "Gapiring UZ" : "Navoiy UZ"}
          </span>
          <span className="hidden sm:inline text-zinc-700">/</span>
          <span className="hidden sm:inline text-[12px] text-zinc-500 truncate">
            {selectedVoice ? selectedVoice.name : "—"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/[0.07] bg-white/[0.02] text-[10.5px] font-mono text-zinc-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeReady ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {catalog === "gapiring_uz"
              ? hasGp
                ? "CPU · 24/7"
                : "CPU · O‘chiq"
              : hasHf
                ? "GPU · Tayyor"
                : "GPU · Ulanmagan"}
          </span>
          <button
            onClick={() => replaceTextWithUndo(COMPLEX_SAMPLE)}
            className="px-2.5 py-1.5 rounded-md border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[12px] text-zinc-300 transition cursor-pointer"
          >
            Namuna matn
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left: Open Script Canvas */}
        <section className="flex-1 min-w-0 flex flex-col">
          {/* Script Toolbar */}
          <div className="px-5 sm:px-6 py-2.5 border-b border-white/[0.05] flex flex-wrap items-center gap-1.5">
            {["o‘", "g‘", "’"].map((ch) => (
              <button
                key={ch}
                onClick={() => insertAtCursor(ch)}
                className="px-2 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-[12px] font-mono text-zinc-300 transition cursor-pointer"
              >
                {ch}
              </button>
            ))}

            <span className="h-4 w-px bg-white/[0.08] mx-1.5" />

            <button
              onClick={() => replaceTextWithUndo(quickCyrToLat(text))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-[12px] text-zinc-300 transition cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5 text-zinc-400" />
              Kirill → Lotin
            </button>

            {undoText !== null && (
              <button
                onClick={() => {
                  setText(undoText);
                  setUndoText(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-[12px] text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
                title="Oldingi matnni qaytarish"
              >
                <RotateCcw className="h-3 w-3" />
                Tiklash
              </button>
            )}

            {text.length > 0 && (
              <button
                onClick={() => replaceTextWithUndo("")}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-red-500/10 hover:border-red-500/20 text-[12px] text-zinc-500 hover:text-red-300 transition cursor-pointer"
                title="Matnni tozalash"
              >
                <Trash2 className="h-3 w-3" />
                <span className="hidden sm:inline">Tozalash</span>
              </button>
            )}

            <button
              onClick={handlePreview}
              disabled={previewLoading || !text.trim()}
              className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] text-[12px] text-zinc-300 transition cursor-pointer disabled:opacity-50"
            >
              {previewLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-zinc-400" />
              )}
              Talaffuz ko‘rish
            </button>
          </div>

          {/* Editor Area */}
          <div className="flex-1 min-h-[260px] px-5 sm:px-8 py-6 flex flex-col overflow-y-auto">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleGenerate();
                }
              }}
              placeholder="O‘zbekcha matn kiriting yoki bu yerga joylang..."
              className="w-full flex-1 min-h-[220px] resize-none bg-transparent text-[16px] sm:text-[17px] leading-[1.75] text-[#F4F4F5] placeholder:text-zinc-600 focus:outline-none tracking-[-0.005em]"
            />

            {/* Normalization Drawer */}
            {preview && (
              <div className="mt-4 rounded-lg border border-white/[0.08] bg-[#111113] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.06em] text-zinc-400">
                    O‘qilish matni · {preview.chunks.length} bo‘lak · ~{preview.estimatedDurationSec}s
                  </span>
                  <button
                    onClick={() => setPreview(null)}
                    className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                    aria-label="Yopish"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-[12px] leading-relaxed text-zinc-300 font-mono whitespace-pre-wrap">
                  {preview.normalizedText}
                </p>
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}
          </div>

          {/* Expression Tags & Memlar Strip */}
          <div className="px-5 sm:px-6 py-2.5 border-t border-white/[0.05] flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-zinc-600 mr-1 shrink-0">
              Teglar
            </span>
            {onOpenMemes && (
              <button
                type="button"
                onClick={onOpenMemes}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E85D2F]/35 bg-[#E85D2F]/12 hover:bg-[#E85D2F]/22 text-[11px] font-medium text-[#F5B097] whitespace-nowrap transition cursor-pointer shrink-0"
              >
                <Volume2 className="h-3 w-3" />
                + Mem tanlash
              </button>
            )}
            <button
              type="button"
              onClick={() => insertAtCursor("[mem: auto]")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.09] text-[11px] text-zinc-300 hover:text-white whitespace-nowrap transition cursor-pointer shrink-0"
            >
              <Sparkles className="h-3 w-3 text-[#E85D2F]" />
              Avto mem
            </button>
            <span className="h-3.5 w-px bg-white/[0.08] mx-0.5 shrink-0" />
            {audioTags.map((t) => (
              <button
                key={t.tag}
                onClick={() => insertAtCursor(t.tag)}
                className="px-2 py-1 rounded border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.08] hover:border-white/[0.18] text-[11px] text-zinc-400 hover:text-zinc-100 whitespace-nowrap transition cursor-pointer shrink-0"
              >
                {t.labelUz}
              </button>
            ))}
          </div>

          {/* Action Footer */}
          <div className="relative overflow-hidden px-4 sm:px-6 py-3.5 border-t border-white/[0.06] bg-[#0C0C0E] flex items-center justify-between gap-3">
            {loading && (
              <div className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-white/[0.05] overflow-hidden">
                <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#E85D2F] to-transparent animate-shimmer" />
              </div>
            )}
            <div className="flex items-center gap-2.5 sm:gap-3 text-[11px] font-mono tabular-nums text-zinc-500">
              <span>{text.length} belgi</span>
              <span className="text-zinc-700">·</span>
              <span>~{estSec}s</span>
              <span className="hidden sm:inline text-zinc-700">·</span>
              <span className="hidden sm:inline text-zinc-600">Ctrl + Enter</span>
            </div>

            <button
              onClick={handleGenerate}
              disabled={loading || !text.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#F4F4F5] hover:bg-white text-[#09090B] text-[13px] font-semibold disabled:opacity-40 transition cursor-pointer tabular-nums"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Sintez · {elapsedSec.toFixed(1)}s
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Ovoz yaratish
                </>
              )}
            </button>
          </div>

          {/* Real Waveform Transport Dock */}
          {latestAudio?.usedMemes && latestAudio.usedMemes.length > 0 && (
            <div className="px-5 sm:px-6 py-2 border-t border-white/[0.06] bg-[#0D0D10] flex items-center gap-1.5 flex-wrap text-[10.5px] font-mono">
              <span className="text-zinc-500 mr-1">Qo‘shilgan memlar:</span>
              {latestAudio.usedMemes.map((m, idx) => (
                <span
                  key={`${m.slug}-${idx}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#E85D2F]/35 bg-[#E85D2F]/12 text-[#F5B097]"
                >
                  <Volume2 className="h-2.5 w-2.5" />
                  {m.title}
                  {m.autoSelected ? " · avto" : ""}
                </span>
              ))}
            </div>
          )}
          <AudioPlayer item={latestAudio} />
        </section>

        {/* Right: Studio Inspector Rail */}
        <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#0E0E10] overflow-y-auto divide-y divide-white/[0.06]">
          {/* Section: Voice */}
          <div className="p-5 space-y-3">
            {/* 2-Catalog Switcher */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 bg-[#161618] p-1 rounded-lg border border-white/[0.06] text-[11px]">
                {(
                  [
                    ["gapiring_uz", "Gapiring (24/7)"],
                    ["navoiy_uz", "Navoiy (GPU)"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => switchCatalog(id)}
                    className={`py-1.5 rounded font-medium transition cursor-pointer ${
                      catalog === id
                        ? "bg-[#F4F4F5] text-[#09090B]"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="text-[10.5px] font-mono text-zinc-500 px-0.5">
                {catalog === "gapiring_uz"
                  ? "O‘zbekcha · 24/7 CPU · Jiddiy diktor"
                  : "O‘zbekcha · GPU · Hissiyot & klon"}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.08em] text-zinc-500">
                <span>Ovoz ({filteredVoices.length})</span>
              </div>
              <div className="flex bg-[#161618] p-0.5 rounded-md border border-white/[0.06] text-[10px]">
                {(
                  [
                    ["all", "Barchasi"],
                    ["female", "Ayol"],
                    ["male", "Erkak"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setGenderFilter(val)}
                    className={`px-2 py-0.5 rounded cursor-pointer transition ${
                      genderFilter === val
                        ? "bg-white/[0.12] text-white"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              {filteredVoices.map((v) => {
                const active = selectedVoice?.id === v.id;
                const isFemale = v.gender === "female";
                return (
                  <button
                    key={v.id}
                    onClick={() => setVoiceId(v.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? "border-white/[0.18] bg-[#18181B]"
                        : "border-transparent hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="relative h-7 w-7 shrink-0 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center font-mono text-[10px] text-zinc-200">
                      {v.name.slice(0, 2).toUpperCase()}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#0E0E10] ${
                          isFemale ? "bg-[#D99B8A]" : "bg-[#7FA1BD]"
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-white truncate">
                        {v.name}
                      </div>
                      <div className="text-[10.5px] text-zinc-500 truncate">
                        {v.styleLabelUz}
                      </div>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 text-[#E85D2F] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section: Delivery */}
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.08em] text-zinc-500">
              <SlidersHorizontal className="h-3 w-3" />
              <span>Ijro sozlamalari</span>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1.5">Hissiyot</label>
              <select
                value={emotion}
                onChange={(e) => setEmotion(e.target.value)}
                className="w-full rounded-lg border border-white/[0.08] bg-[#111113] px-3 py-2 text-[12.5px] text-white focus:outline-none focus:border-white/25"
              >
                {catalog === "navoiy_uz" ? (
                  <optgroup label="Navoiy TTS (GPU — 11 ta haqiqiy hissiyot)">
                    <option value="warm">Iliq / Mehribon</option>
                    <option value="calm">Sokin / Vazmin</option>
                    <option value="happy">Xursand / Quvnoq</option>
                    <option value="excited">Jo‘shqin / Qahramonona</option>
                    <option value="drama">Drama / Chuqur</option>
                    <option value="sad">Xafa / Tragik</option>
                    <option value="angry">Jahldor</option>
                    <option value="surprised">Hayratda</option>
                    <option value="whisper">Pichirlab</option>
                    <option value="worried">Xavotirli / Sirli</option>
                    <option value="tired">Charchagan</option>
                    <option value="sceptical">Shubhali / Kinoyali</option>
                  </optgroup>
                ) : (
                  <>
                    <optgroup label="Ovozning asl xarakteri">
                      <option value="neutral">Asl xarakter (Ovozning o‘zi)</option>
                    </optgroup>
                    <optgroup label="Drama & Kino (Large v2 — tiniq)">
                      <option value="drama">Drama / Kino (Hikoya)</option>
                      <option value="storyteller">Hikoyachi / Ertak</option>
                      <option value="heroic">Qahramonona / Epik</option>
                      <option value="monologue">Monolog / Ichki ovoz</option>
                      <option value="suspense">Sirli / Tarang</option>
                      <option value="heartbroken">Yurakdan ezilib (Tragik)</option>
                      <option value="romantic">Romantik / Mayin</option>
                      <option value="fearful">Qo‘rquv / Vahima</option>
                      <option value="sceptical">Shubhali / Kinoyali</option>
                    </optgroup>
                    <optgroup label="Asosiy ohanglar">
                      <option value="warm">Iliq / Mehribon</option>
                      <option value="happy">Xursand / Quvnoq</option>
                      <option value="calm">Sokin / Vazmin</option>
                      <option value="serious">Jiddiy / Diktor</option>
                      <option value="empathetic">Hamdart / Samimiy</option>
                      <option value="persuasive">Ishontiruvchi</option>
                      <option value="excited">Jo‘shqin / Hayajonli</option>
                      <option value="whisper">Mayin / Yumshoq</option>
                    </optgroup>
                    <optgroup label="Jonli inson hissiyotlari">
                      <option value="laughs">Kulib / Hazil</option>
                      <option value="joking">Hazilkash</option>
                      <option value="curious">Qiziquvchan</option>
                      <option value="grateful">Minnatdor</option>
                      <option value="surprised">Hayratda</option>
                      <option value="worried">Xavotirli</option>
                      <option value="sad">Xafa / G‘amgin</option>
                      <option value="tired">Charchagan</option>
                      <option value="confused">Hayron / Ikkilanib</option>
                      <option value="hurried">Shoshilib</option>
                      <option value="irritated">Asabiy / Norozi</option>
                      <option value="angry">Jahldor</option>
                      <option value="elderly">Keksa (ovoz o‘zgaradi)</option>
                    </optgroup>
                  </>
                )}
              </select>

              {/* Tezkor Drama preset tugmalari */}
              <div className="flex flex-wrap gap-1 mt-2">
                {(catalog === "navoiy_uz"
                  ? ([
                      ["warm", "Iliq"],
                      ["drama", "Drama"],
                      ["happy", "Xursand"],
                      ["whisper", "Pichirlab"],
                      ["worried", "Sirli"],
                      ["angry", "Jahldor"],
                    ] as const)
                  : ([
                      ["neutral", "Asl"],
                      ["drama", "Drama"],
                      ["storyteller", "Hikoya"],
                      ["heroic", "Epik"],
                      ["monologue", "Monolog"],
                      ["suspense", "Sirli"],
                    ] as const)
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setEmotion(val)}
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-medium transition cursor-pointer ${
                      emotion === val
                        ? "border-[#E85D2F]/60 bg-[#E85D2F]/15 text-[#F5B097]"
                        : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:text-zinc-100 hover:border-white/[0.16]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {catalog === "gapiring_uz" && (
                <p className="text-[10.5px] text-zinc-500 mt-1.5 leading-snug">
                  “Asl xarakter” har bir ovozning o‘z uslubini saqlaydi. Drama va Monolog ovoz kimligini o‘zgartirmaydi.
                </p>
              )}
            </div>

            {catalog === "gapiring_uz" && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1.5">Nutq uslubi</label>
                  <div className="grid grid-cols-2 gap-1 bg-[#161618] p-1 rounded-lg border border-white/[0.06] text-[11px]">
                    {(
                      [
                        ["literary", "Adabiy"],
                        ["conversational", "Jonli suhbat"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setNormalizeStyle(id)}
                        className={`py-1.5 rounded font-medium transition cursor-pointer ${
                          normalizeStyle === id
                            ? "bg-white/[0.12] text-white"
                            : "text-zinc-500 hover:text-zinc-300"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setNaturalPauses((v) => !v)}
                  className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-[11.5px] text-zinc-300 leading-snug">
                    Tabiiy inson to‘xtashlari (jonli nafas)
                  </span>
                  <span
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                      naturalPauses ? "bg-[#E85D2F]" : "bg-zinc-800"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full transition-transform ${
                        naturalPauses ? "translate-x-4 bg-white" : "translate-x-0.5 bg-zinc-400"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Tezlik</span>
                <span className="font-mono tabular-nums text-zinc-200">{speed.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="studio-fader"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-400">Pauza uzunligi</span>
                <span className="font-mono tabular-nums text-zinc-200">{pauseScale.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.1}
                value={pauseScale}
                onChange={(e) => setPauseScale(Number(e.target.value))}
                className="studio-fader"
              />
            </div>
          </div>

          {/* Section: Output */}
          <div className="p-5 space-y-4">
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-zinc-500">
              Chiqish
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1.5">Format</label>
              <div className="grid grid-cols-3 gap-1 bg-[#161618] p-1 rounded-lg border border-white/[0.06]">
                {(["mp3", "ogg", "wav"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() => setFormat(fmt)}
                    className={`py-1.5 rounded text-[11px] font-mono uppercase transition cursor-pointer ${
                      format === fmt
                        ? "bg-white/[0.12] text-white font-medium"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">Dvigatel</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as ProviderId)}
                  className="w-full rounded-lg border border-white/[0.08] bg-[#111113] px-2.5 py-2 text-[12px] text-white focus:outline-none"
                >
                  <option value="auto">Avto</option>
                  <option value="gapiring">Gapiring {hasGp ? "●" : "○"}</option>
                  <option value="hf_space">Navoiy {hasHf ? "●" : "○"}</option>
                  <option value="elevenlabs">11Labs {hasEl ? "●" : "○"}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">Yozuv</label>
                <select
                  value={scriptMode}
                  onChange={(e) => setScriptMode(e.target.value as "auto" | "latin" | "cyrillic")}
                  className="w-full rounded-lg border border-white/[0.08] bg-[#111113] px-2.5 py-2 text-[12px] text-white focus:outline-none"
                >
                  <option value="auto">Avto</option>
                  <option value="latin">Lotin</option>
                  <option value="cyrillic">Kirill</option>
                </select>
              </div>
            </div>

            {(provider === "elevenlabs" || selectedVoice?.provider === "elevenlabs") && (
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">ElevenLabs modeli</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.08] bg-[#111113] px-2.5 py-2 text-[12px] text-white focus:outline-none"
                >
                  <option value="eleven_v4">eleven_v4</option>
                  <option value="eleven_v4_turbo">eleven_v4_turbo</option>
                  <option value="eleven_v3">eleven_v3</option>
                  <option value="eleven_flash_v2_5">eleven_flash_v2_5</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAutoMemes((v) => !v)}
              className="w-full flex items-center justify-between gap-4 pt-3 border-t border-white/[0.06] text-left cursor-pointer"
            >
              <span className="text-[12px] text-zinc-300 leading-snug pr-2">
                Mos joylarga o‘zi mem qo‘shsin (MyInstants)
              </span>
              <span
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  autoMemes ? "bg-[#E85D2F]" : "bg-zinc-800"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full transition-transform ${
                    autoMemes
                      ? "translate-x-4 bg-white"
                      : "translate-x-0.5 bg-zinc-400"
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setNormalizeText((v) => !v)}
              className="w-full flex items-center justify-between gap-4 pt-3 border-t border-white/[0.06] text-left cursor-pointer"
            >
              <span className="text-[12px] text-zinc-300 leading-snug pr-2">
                Son, sana va qisqartmalarni so‘z bilan o‘qish
              </span>
              <span
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                  normalizeText ? "bg-[#F4F4F5]" : "bg-zinc-800"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full transition-transform ${
                    normalizeText
                      ? "translate-x-4 bg-[#09090B]"
                      : "translate-x-0.5 bg-zinc-400"
                  }`}
                />
              </span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
