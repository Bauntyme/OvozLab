import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Pause, Play } from "lucide-react";
import { formatDuration } from "../api";
import type { GenerationItem } from "../types";

interface AudioPlayerProps {
  item: GenerationItem | null;
}

const BAR_COUNT = 72;

function fallbackPeaks(seed: string): number[] {
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const code = seed.charCodeAt(i % Math.max(1, seed.length));
    const wave = Math.sin(i * 0.35) * 0.25 + 0.5;
    return Math.max(0.14, Math.min(0.95, wave * 0.65 + ((code * (i + 3)) % 40) / 100));
  });
}

function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function AudioPlayer({ item }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [playError, setPlayError] = useState("");

  const fallback = useMemo(() => fallbackPeaks(item?.id || "ovozlab"), [item?.id]);
  const bars = peaks ?? fallback;

  // Audioni BIR MARTA yuklab, bitta xotira buferidan ham <audio> (blob URL),
  // ham waveform peaks decode qilamiz — bir vaqtda 2 ta stream ketib uzilish/drlash bo'lmaydi!
  useEffect(() => {
    if (!item?.audioUrl) return;
    let cancelled = false;
    let createdUrl: string | null = null;
    setPeaks(null);
    setBlobUrl(null);
    setCurrentTime(0);
    setDuration(0);
    setPlaying(false);
    setPlayError("");

    fetch(item.audioUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((buf) => {
        if (cancelled) return;
        const mime = item.format === "wav" ? "audio/wav" : item.format === "ogg" ? "audio/ogg" : "audio/mpeg";
        createdUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
        setBlobUrl(createdUrl);

        // Waveform peaks faqat xotirada OfflineAudioContext bilan hisoblanadi —
        // apparat AudioContext ochilmaydi, shuning uchun ijroda "tk" / uzilish bo'lmaydi!
        const decodeTask = () => {
          if (cancelled) return;
          const OfflineCtx =
            window.OfflineAudioContext ||
            (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
          if (!OfflineCtx) return;
          const ctx = new OfflineCtx(1, 1, 24000);
          ctx
            .decodeAudioData(buf.slice(0))
            .then((decoded) => {
              const channel = decoded.getChannelData(0);
              const block = Math.max(1, Math.floor(channel.length / BAR_COUNT));
              const out: number[] = [];
              let maxPeak = 0.001;
              for (let i = 0; i < BAR_COUNT; i++) {
                const start = i * block;
                let sum = 0;
                for (let j = 0; j < block && start + j < channel.length; j++) {
                  const v = Math.abs(channel[start + j]);
                  if (v > sum) sum = v;
                }
                out.push(sum);
                if (sum > maxPeak) maxPeak = sum;
              }
              if (!cancelled) {
                setPeaks(out.map((v) => Math.max(0.1, Math.min(1, v / maxPeak))));
              }
            })
            .catch(() => undefined);
        };
        window.setTimeout(decodeTask, 120);
      })
      .catch(() => {
        if (!cancelled) {
          // Blob fetch ishlamasa to'g'ridan-to'g'ri audioUrl bilan ijro etamiz
          setBlobUrl(item.audioUrl);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item?.id, item?.audioUrl, item?.format]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !blobUrl) return;
    audio.playbackRate = rate;
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }, [blobUrl]);

  const total = duration > 0 ? duration : (item?.durationMs || 0) / 1000;
  const progress = total > 0 ? Math.min(1, currentTime / total) : 0;

  // High-DPI canvas waveform renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !item) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const step = w / bars.length;
    const barW = Math.max(1.5, Math.min(3, step * 0.55));
    const mid = h / 2;

    for (let i = 0; i < bars.length; i++) {
      const ratio = i / bars.length;
      const barH = Math.max(3, bars[i] * (h - 4));
      const x = i * step + (step - barW) / 2;
      const y = mid - barH / 2;

      if (ratio <= progress) {
        ctx.fillStyle = "#F4F4F5";
      } else if (hoverRatio !== null && ratio <= hoverRatio) {
        ctx.fillStyle = "rgba(244,244,245,0.42)";
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.16)";
      }
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.5);
      ctx.fill();
    }

    // Playhead indicator
    if (total > 0) {
      const px = Math.min(w - 1, Math.max(0, progress * w));
      ctx.fillStyle = "#E85D2F";
      ctx.fillRect(px, 0, 1.5, h);
    }
  }, [bars, progress, hoverRatio, total, item]);

  if (!item) return null;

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

  const copyUrl = () => {
    const absUrl = item.audioUrl.startsWith("http")
      ? item.audioUrl
      : `${window.location.origin}${item.audioUrl}`;
    navigator.clipboard?.writeText(absUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.code === "Space" && e.target === e.currentTarget) {
          e.preventDefault();
          togglePlay();
        }
      }}
      className="border-t border-white/[0.08] bg-[#0E0E10] px-4 sm:px-6 py-3 focus:outline-none"
    >
      <audio
        ref={audioRef}
        src={blobUrl || undefined}
        preload="auto"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onError={() => {
          setPlaying(false);
          setPlayError("Audio faylni ijro etib bo‘lmadi.");
        }}
        onEnded={() => setPlaying(false)}
      />

      <div className="flex items-center gap-3 sm:gap-4">
        {/* Play / Pause */}
        <button
          onClick={togglePlay}
          className="h-9 w-9 shrink-0 rounded-full bg-[#F4F4F5] hover:bg-white text-[#09090B] flex items-center justify-center transition cursor-pointer"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
        </button>

        {/* Meta + Waveform */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-zinc-100 truncate">{item.voiceName}</span>
              <span className="text-zinc-600">•</span>
              <span className="font-mono text-zinc-500 uppercase">{item.format}</span>
              <span className="hidden sm:inline font-mono text-zinc-500">
                {item.modelUsed || "navoiy-tts"}
              </span>
              {typeof item.generationMs === "number" && item.generationMs > 0 && (
                <span className="hidden md:inline px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.07] font-mono text-[10px] tabular-nums text-emerald-300/90">
                  {item.fromCache ? "kesh · " : ""}
                  {(item.generationMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-zinc-400 shrink-0">
              <span className="text-zinc-100">{formatTimecode(currentTime)}</span>
              <span className="text-zinc-600 mx-1">/</span>
              <span>{formatDuration(total * 1000)}</span>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            className="w-full h-7 block cursor-pointer"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
            }}
            onMouseLeave={() => setHoverRatio(null)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
            }}
          />
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={cycleRate}
            title="Ijro tezligi"
            className="px-2 py-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-mono tabular-nums text-zinc-300 transition cursor-pointer"
          >
            {rate.toFixed(rate === 1 ? 0 : 2)}×
          </button>
          <button
            onClick={copyUrl}
            title="Audio havolasini nusxalash"
            className="p-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-zinc-300 transition cursor-pointer"
            aria-label="Audio havolasini nusxalash"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <a
            href={downloadHref}
            download
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.1] text-[11px] font-medium text-zinc-100 transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline uppercase">{item.format}</span>
          </a>
        </div>
      </div>

      {playError && (
        <div className="mt-2 text-[11px] font-mono text-red-300">{playError}</div>
      )}

      {item.fallbackUsed && item.fallbackReason && (
        <div className="mt-2 text-[11px] font-mono text-amber-300/90">
          Zaxira provayder ishlatildi: {item.fallbackReason}
        </div>
      )}
    </div>
  );
}
