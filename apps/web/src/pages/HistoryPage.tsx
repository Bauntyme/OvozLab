import { useEffect, useState } from "react";
import { Download, Play, Search, Trash2 } from "lucide-react";
import { api, formatDuration } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import type { GenerationItem } from "../types";

export function HistoryPage() {
  const [items, setItems] = useState<GenerationItem[]>([]);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<GenerationItem | null>(null);

  const load = async (q = search) => {
    const res = await api.history(q);
    setItems(res.items);
  };

  useEffect(() => {
    load("").catch(() => undefined);
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Audio Tarix</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Web Studio, API va ChatGPT MCP orqali yaratilgan barcha o‘zbekcha audiolar
          </p>
        </div>
        <div className="relative">
          <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(e.target.value).catch(() => undefined);
            }}
            placeholder="Qidirish..."
            className="rounded-xl border border-white/10 bg-[#10141d] pl-9 pr-3 py-2 text-xs text-white"
          />
        </div>
      </div>

      <AudioPlayer item={active} />

      <div className="space-y-2.5">
        {items.length === 0 && (
          <div className="rounded-2xl border border-white/8 bg-[#10141d]/60 p-8 text-center text-sm text-zinc-500">
            Hali birorta audio yaratilmagan. Studio’dan birinchi sinovni qiling!
          </div>
        )}
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl border border-white/8 bg-[#10141d]/85 p-4 flex flex-wrap items-center gap-3"
          >
            <button
              onClick={() => setActive(item)}
              className="h-9 w-9 shrink-0 rounded-full bg-white/8 hover:bg-violet-500/30 flex items-center justify-center text-white cursor-pointer"
            >
              <Play className="h-4 w-4 ml-0.5" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="text-sm text-zinc-100 truncate">{item.rawText}</div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 mt-1 font-mono">
                <span className="text-violet-300">{item.voiceName}</span>
                <span>•</span>
                <span>{formatDuration(item.durationMs)}</span>
                <span>•</span>
                <span>{item.providerUsed}</span>
                <span>•</span>
                <span className="uppercase">{item.source}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <a
                href={item.audioUrl.includes("?") ? `${item.audioUrl}&download=1` : `${item.audioUrl}?download=1`}
                download
                className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-zinc-200"
              >
                <Download className="h-4 w-4" />
              </a>
              <button
                onClick={async () => {
                  await api.deleteHistory(item.id);
                  if (active?.id === item.id) setActive(null);
                  await load();
                }}
                className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
