import { useEffect, useState } from "react";
import { Check, Copy, Download, Play, Search, Trash2, X } from "lucide-react";
import { api, formatDuration } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import type { GenerationItem } from "../types";

export function HistoryPage() {
  const [items, setItems] = useState<GenerationItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<GenerationItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = async (q = search) => {
    setLoading(true);
    try {
      const res = await api.history(q);
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load("").catch(() => undefined);
  }, []);

  const copyLink = (item: GenerationItem) => {
    const absUrl = item.audioUrl.startsWith("http")
      ? item.audioUrl
      : `${window.location.origin}${item.audioUrl}`;
    navigator.clipboard?.writeText(absUrl).catch(() => undefined);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const engineLabel = (item: GenerationItem) => {
    if (item.modelUsed?.startsWith("mixed")) return { text: "Mixed", cls: "text-amber-300" };
    if (item.providerUsed === "gapiring") return { text: "Gapiring", cls: "text-emerald-300/90" };
    if (item.providerUsed === "hf_space") return { text: "Navoiy", cls: "text-[#F2A081]" };
    return { text: "11Labs", cls: "text-zinc-300" };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">Tarix</h2>
          <p className="text-[13px] text-zinc-400 mt-1">
            Studio, API va ChatGPT MCP orqali yaratilgan barcha audiolar
          </p>
        </div>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(e.target.value).catch(() => undefined);
            }}
            placeholder="Matn bo‘yicha qidirish..."
            className="w-56 rounded-lg border border-white/[0.08] bg-[#111113] pl-8 pr-8 py-1.5 text-[12.5px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
          />
          {search && (
            <button
              onClick={() => {
                setSearch("");
                load("").catch(() => undefined);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
              aria-label="Tozalash"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {active && (
        <div className="rounded-xl border border-white/[0.08] overflow-hidden">
          <AudioPlayer item={active} />
        </div>
      )}

      <div className="rounded-xl border border-white/[0.07] bg-[#111113] divide-y divide-white/[0.06]">
        {loading && items.length === 0 && (
          <div className="p-10 text-center text-[12px] font-mono text-zinc-500">Yuklanmoqda...</div>
        )}
        {!loading && items.length === 0 && (
          <div className="p-10 text-center text-[13px] text-zinc-500">
            {search.trim()
              ? `"${search}" bo‘yicha audio topilmadi.`
              : "Hali birorta audio yaratilmagan. Studio’dan birinchi yozuvni qiling."}
          </div>
        )}
        {items.map((item) => {
          const isCurrent = active?.id === item.id;
          const eng = engineLabel(item);
          return (
            <div
              key={item.id}
              className={`px-4 py-3.5 flex flex-wrap items-center gap-3 transition ${
                isCurrent ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
              }`}
            >
              <button
                onClick={() => setActive(item)}
                className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition cursor-pointer ${
                  isCurrent
                    ? "bg-[#F4F4F5] text-[#09090B]"
                    : "border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.1] text-white"
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              </button>

              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-zinc-100 truncate">{item.rawText}</div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 mt-0.5 font-mono tabular-nums">
                  <span className="text-zinc-300">{item.voiceName}</span>
                  <span>·</span>
                  <span className={eng.cls}>{eng.text}</span>
                  <span>·</span>
                  <span>{formatDuration(item.durationMs)}</span>
                  <span>·</span>
                  <span className="uppercase">{item.format}</span>
                  <span>·</span>
                  <span className="uppercase">{item.source}</span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => copyLink(item)}
                  title="Havolani nusxalash"
                  className="p-2 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer transition"
                >
                  {copiedId === item.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={item.audioUrl.includes("?") ? `${item.audioUrl}&download=1` : `${item.audioUrl}?download=1`}
                  download
                  className="p-2 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] transition"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
                <button
                  onClick={async () => {
                    await api.deleteHistory(item.id);
                    if (active?.id === item.id) setActive(null);
                    await load();
                  }}
                  className="p-2 rounded-md text-zinc-600 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
