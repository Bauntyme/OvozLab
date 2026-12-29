import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, Volume2 } from "lucide-react";
import { formatDuration } from "../api";
import type { GenerationItem } from "../types";

interface AudioPlayerProps {
  item: GenerationItem | null;
}

export function AudioPlayer({ item }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);

  const bars = useMemo(() => {
    const seed = item?.id || "ovozlab";
    return Array.from({ length: 48 }, (_, i) => {
      const code = seed.charCodeAt(i % seed.length);
      return 22 + ((code * (i + 7)) % 72);
    });
  }, [item?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !item) return;
    setCurrentTime(0);
    setPlaying(false);
    audio.load();
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }, [item?.id, item?.audioUrl]);

  if (!item) return null;

  const total = duration > 0 ? duration : item.durationMs / 1000;
  const progress = total > 0 ? Math.min(1, currentTime / total) : 0;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play().then(() => setPlaying(true)).catch(() => undefined);
    }
  };

  const seek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !total) return;
    audio.currentTime = ratio * total;
    setCurrentTime(audio.currentTime);
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.25 : rate === 1.25 ? 1.5 : rate === 1.5 ? 0.85 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const downloadHref = item.audioUrl.includes("?")
    ? `${item.audioUrl}&download=1`
    : `${item.audioUrl}?download=1`;

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111520]/95 backdrop-blur-xl p-4 shadow-2xl shadow-black/40">
      <audio
        ref={audioRef}
        src={item.audioUrl}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => setPlaying(false)}
      />

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={togglePlay}
          className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-br from-violet-500 to-teal-400 text-white flex items-center justify-center shadow-lg shadow-violet-500/25 hover:scale-105 transition cursor-pointer"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1.5 flex-wrap">
            <span className="font-semibold text-zinc-100">{item.voiceName}</span>
            <span className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-mono uppercase">
              {item.providerUsed}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10px] font-mono uppercase">
              {item.format}
            </span>
            {item.fallbackUsed && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                Fallback: Edge-TTS
              </span>
            )}
          </div>

          <div
            className="flex items-end gap-[3px] h-9 cursor-pointer group"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
            }}
          >
            {bars.map((h, i) => {
              const active = i / bars.length <= progress;
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-full transition-colors ${
                    active
                      ? "bg-gradient-to-t from-violet-500 to-teal-300"
                      : "bg-white/15 group-hover:bg-white/25"
                  }`}
                  style={{ height: `${h}%` }}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 mt-1">
            <span>{formatDuration(currentTime * 1000)}</span>
            <span>{formatDuration(total * 1000)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={cycleRate}
            className="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-mono text-zinc-200 cursor-pointer"
          >
            {rate}×
          </button>
          <a
            href={downloadHref}
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-medium text-white transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{item.format.toUpperCase()}</span>
          </a>
        </div>
      </div>

      {item.fallbackUsed && item.fallbackReason && (
        <div className="mt-2.5 flex items-center gap-2 text-[11px] text-amber-200/80 bg-amber-500/10 rounded-lg px-3 py-1.5">
          <Volume2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">HF ZeroGPU vaqtincha javob bermadi, Edge-TTS ishlatildi: {item.fallbackReason}</span>
        </div>
      )}
    </div>
  );
}
