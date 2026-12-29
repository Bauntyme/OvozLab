import { useState } from "react";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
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
  const defaultFemale = voices.find((v) => v.gender === "female")?.id || "hf-nilufar";
  const defaultMale = voices.find((v) => v.gender === "male")?.id || "hf-davron";

  const [lines, setLines] = useState<Line[]>([
    {
      id: "1",
      speaker: "Nilufar",
      voiceId: defaultFemale,
      text: "Assalomu alaykum! Bugun OvozLab haqida gaplashamizmi?",
      pauseAfterMs: 450,
    },
    {
      id: "2",
      speaker: "Davron",
      voiceId: defaultMale,
      text: "Albatta! Endi o‘zbek tilida qiz bola va erkak ovozlari bilan bemalol podkast qilsa bo‘ladi.",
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
        speaker: lines.length % 2 === 0 ? "Nilufar" : "Davron",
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Ko‘p ovozli Dialog / Podkast</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Qiz bola va o‘g‘il bola ovozlarini navbatma-navbat bitta audio faylga birlashtiring
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as AudioFormat)}
            className="rounded-xl border border-white/10 bg-[#10141d] px-3 py-2 text-xs text-white"
          >
            <option value="mp3">MP3</option>
            <option value="ogg">OGG (Telegram)</option>
            <option value="wav">WAV</option>
          </select>
          <button
            onClick={addLine}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/6 hover:bg-white/12 text-xs font-medium text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Qator qo‘shish
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {lines.map((line, idx) => (
          <div
            key={line.id}
            className="rounded-2xl border border-white/8 bg-[#10141d]/90 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-zinc-500 w-6">#{idx + 1}</span>
              <input
                value={line.speaker}
                onChange={(e) => updateLine(line.id, { speaker: e.target.value })}
                placeholder="Ism"
                className="w-32 rounded-lg border border-white/10 bg-[#090c13] px-2.5 py-1.5 text-xs text-white"
              />
              <select
                value={line.voiceId}
                onChange={(e) => updateLine(line.id, { voiceId: e.target.value })}
                className="flex-1 min-w-[180px] rounded-lg border border-white/10 bg-[#090c13] px-2.5 py-1.5 text-xs text-white"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} — {v.gender === "female" ? "Qiz bola" : "Erkak"}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={100}
                max={3000}
                step={50}
                value={line.pauseAfterMs}
                onChange={(e) => updateLine(line.id, { pauseAfterMs: Number(e.target.value) })}
                className="w-24 rounded-lg border border-white/10 bg-[#090c13] px-2.5 py-1.5 text-xs text-zinc-300 font-mono"
                title="Pauza (ms)"
              />
              <span className="text-[11px] text-zinc-500">ms</span>
              <button
                onClick={() => removeLine(line.id)}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer ml-auto"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={2}
              value={line.text}
              onChange={(e) => updateLine(line.id, { text: e.target.value })}
              placeholder="Shu diktor aytadigan gap..."
              className="w-full rounded-xl border border-white/8 bg-[#090c13] p-3 text-sm text-zinc-100 focus:outline-none focus:border-violet-500/60"
            />
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="flex justify-end">
        <button
          onClick={runDialogue}
          disabled={loading}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-500 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Dialog audio yaratish
        </button>
      </div>

      <AudioPlayer item={audio} />
    </div>
  );
}
