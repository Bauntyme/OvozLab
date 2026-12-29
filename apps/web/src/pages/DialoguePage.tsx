import { useState } from "react";
import { Loader2, Play, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import type { AudioFormat, GenerationItem, VoiceInfo } from "../types";

interface Line {
  id: string;
  speaker: string;
  voiceId: string;
  text: string;
  pauseAfterMs: number;
}

interface DialoguePageProps {
  voices: VoiceInfo[];
  onGenerated: (item: GenerationItem) => void;
}

export function DialoguePage({ voices, onGenerated }: DialoguePageProps) {
  const defaultMale = voices.find((v) => v.provider === "gapiring" && v.gender === "male")?.id || voices.find((v) => v.gender === "male")?.id || "gp-m1-news";
  const defaultFemale = voices.find((v) => v.provider === "gapiring" && v.gender === "female")?.id || voices.find((v) => v.gender === "female")?.id || "gp-f1-news";

  const [lines, setLines] = useState<Line[]>([
    {
      id: "1",
      speaker: "Akmal",
      voiceId: defaultMale,
      text: "Assalomu alaykum. Bugun OvozLab studiyasidagi uchta alohida katalogni ko‘rib chiqamiz.",
      pauseAfterMs: 450,
    },
    {
      id: "2",
      speaker: "Laylo",
      voiceId: defaultFemale,
      text: "Gapiring v2 o‘zbekcha jiddiy diktor, Navoiy TTS GPU klonlash, KittenTTS 2 esa boshqa tillar uchun.",
      pauseAfterMs: 450,
    },
  ]);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [loading, setLoading] = useState(false);
  const [audio, setAudio] = useState<GenerationItem | null>(null);
  const [error, setError] = useState("");

  const addLine = () => {
    const nextVoice = lines.length % 2 === 0 ? defaultFemale : defaultMale;
    setLines((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        speaker: lines.length % 2 === 0 ? "Akmal" : "Laylo",
        voiceId: nextVoice,
        text: "",
        pauseAfterMs: 450,
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<Line>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const removeLine = (id: string) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const runDialogue = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.dialogue({
        lines: lines
          .filter((l) => l.text.trim())
          .map(({ speaker, voiceId, text, pauseAfterMs }) => ({
            speaker,
            voiceId,
            text,
            pauseAfterMs,
          })),
        provider: "auto",
        format,
        speed: 1.0,
      });
      setAudio(res);
      onGenerated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xato");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">Dialog & Podkast</h2>
          <p className="text-[13px] text-zinc-400 mt-1">
            Bir nechta diktor qatorlarini pauza bilan bitta audio trekka yig‘ing
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-[#161618] p-0.5 rounded-md border border-white/[0.06]">
            {(["mp3", "ogg", "wav"] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => setFormat(fmt)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono uppercase cursor-pointer transition ${
                  format === fmt ? "bg-white/[0.12] text-white" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
          <button
            onClick={addLine}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-[12px] font-medium text-white cursor-pointer transition"
          >
            <Plus className="h-3.5 w-3.5" /> Qator qo‘shish
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-[#111113] divide-y divide-white/[0.06] overflow-hidden">
        {lines.map((line, idx) => (
          <div key={line.id} className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums text-zinc-600 w-6">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <input
                value={line.speaker}
                onChange={(e) => updateLine(line.id, { speaker: e.target.value })}
                placeholder="Ism"
                className="w-28 rounded-md border border-white/[0.08] bg-[#0B0B0C] px-2.5 py-1.5 text-[12px] text-white focus:outline-none focus:border-white/25"
              />
              <select
                value={line.voiceId}
                onChange={(e) => updateLine(line.id, { voiceId: e.target.value })}
                className="flex-1 min-w-[170px] rounded-md border border-white/[0.08] bg-[#0B0B0C] px-2.5 py-1.5 text-[12px] text-white focus:outline-none focus:border-white/25"
              >
                <optgroup label="Gapiring v2 — O‘zbekcha (24/7 CPU)">
                  {voices.filter((v) => v.provider === "gapiring").map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {v.styleLabelUz}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Navoiy TTS — O‘zbekcha (GPU)">
                  {voices.filter((v) => v.provider === "hf_space").map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} — {v.gender === "female" ? "Qiz bola" : "Erkak"}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="KittenTTS 2 — Boshqa tillar">
                  {voices.filter((v) => v.provider === "kittentts").map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.languages[0]?.toUpperCase()})
                    </option>
                  ))}
                </optgroup>
              </select>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={100}
                  max={3000}
                  step={50}
                  value={line.pauseAfterMs}
                  onChange={(e) => updateLine(line.id, { pauseAfterMs: Number(e.target.value) })}
                  className="w-20 rounded-md border border-white/[0.08] bg-[#0B0B0C] px-2 py-1.5 text-[12px] text-zinc-300 font-mono tabular-nums focus:outline-none"
                  title="Pauza (ms)"
                />
                <span className="text-[10px] font-mono text-zinc-600">ms</span>
              </div>
              <button
                onClick={() => removeLine(line.id)}
                className="p-1.5 rounded-md text-zinc-600 hover:text-red-400 hover:bg-red-500/10 cursor-pointer ml-auto transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <textarea
              rows={2}
              value={line.text}
              onChange={(e) => updateLine(line.id, { text: e.target.value })}
              placeholder="Shu diktor aytadigan matn..."
              className="w-full rounded-md bg-transparent pl-8 pr-2 py-1 text-[14px] leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:outline-none resize-none"
            />
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="flex justify-end">
        <button
          onClick={runDialogue}
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F5] hover:bg-white text-[#09090B] text-[13px] font-semibold disabled:opacity-40 cursor-pointer transition"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
          Dialog audio yaratish
        </button>
      </div>

      {audio && (
        <div className="rounded-xl border border-white/[0.08] overflow-hidden">
          <AudioPlayer item={audio} />
        </div>
      )}
    </div>
  );
}
