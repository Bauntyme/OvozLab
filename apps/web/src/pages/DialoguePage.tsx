import { useEffect, useState } from "react";
import { Loader2, Play, Plus, Shuffle, Trash2 } from "lucide-react";
import { api } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import type { AudioFormat, GenerationItem, VoiceInfo } from "../types";

interface Line {
  id: string;
  speaker: string;
  voiceId: string;
  emotion: string;
  text: string;
  pauseAfterMs: number;
}

interface DialoguePageProps {
  voices: VoiceInfo[];
  onGenerated: (item: GenerationItem) => void;
}

export function DialoguePage({ voices, onGenerated }: DialoguePageProps) {
  const defaultMale =
    voices.find((v) => v.provider === "gapiring" && v.gender === "male")?.id ||
    voices.find((v) => v.gender === "male")?.id ||
    "gp-m1-news";
  const defaultFemale =
    voices.find((v) => v.provider === "gapiring" && v.gender === "female")?.id ||
    voices.find((v) => v.gender === "female")?.id ||
    "gp-f1-news";

  const [lines, setLines] = useState<Line[]>([
    {
      id: "1",
      speaker: "Akmal",
      voiceId: defaultMale,
      emotion: "neutral",
      text: "Assalomu alaykum. Bugun OvozLab studiyasidagi ikkita alohida katalogni ko‘rib chiqamiz.",
      pauseAfterMs: 450,
    },
    {
      id: "2",
      speaker: "Laylo",
      voiceId: defaultFemale,
      emotion: "neutral",
      text: "Gapiring v2 Large tiniq diktor va drama uchun, Navoiy TTS GPU esa alohida hissiyot va klonlash uchun.",
      pauseAfterMs: 450,
    },
  ]);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audio, setAudio] = useState<GenerationItem | null>(null);
  const [error, setError] = useState("");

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

  const addLine = () => {
    const isMaleTurn = lines.length % 2 === 0;
    const nextVoice = isMaleTurn ? defaultMale : defaultFemale;
    setLines((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        speaker: isMaleTurn ? "Akmal" : "Laylo",
        voiceId: nextVoice,
        emotion: "neutral",
        text: "",
        pauseAfterMs: 450,
      },
    ]);
  };

  const applyDramaPreset = () => {
    setLines([
      {
        id: String(Date.now()),
        speaker: "Hikoyachi",
        voiceId: defaultMale,
        emotion: "drama",
        text: "Tungi shahar jimjit edi. Ammo o‘sha eshik ortida kimdir kutayotganini ikkisi ham bilmasdi.",
        pauseAfterMs: 650,
      },
      {
        id: String(Date.now() + 1),
        speaker: "Laylo",
        voiceId: defaultFemale,
        emotion: "suspense",
        text: "Eshitdingmi? Bu safar qayta olmaymiz. Endi juda kech!",
        pauseAfterMs: 550,
      },
      {
        id: String(Date.now() + 2),
        speaker: "Akmal",
        voiceId: defaultMale,
        emotion: "heroic",
        text: "Qo‘rqma! Men yoningdaman. Oxirigacha boramiz!",
        pauseAfterMs: 450,
      },
    ]);
  };

  const applyMixPreset = () => {
    const umid = voices.find((v) => v.id === "hf-umid") ?? voices.find((v) => v.provider === "hf_space" && v.gender === "male");
    const laylo = voices.find((v) => v.id === "gp-f1-news") ?? voices.find((v) => v.provider === "gapiring" && v.gender === "female");
    setLines([
      {
        id: String(Date.now()),
        speaker: "Umid",
        voiceId: umid?.id || defaultMale,
        emotion: "warm",
        text: "Salom! Mening ovozim Navoiy TTS GPU katalogidan olinmoqda.",
        pauseAfterMs: 450,
      },
      {
        id: String(Date.now() + 1),
        speaker: "Laylo",
        voiceId: laylo?.id || defaultFemale,
        emotion: "drama",
        text: "Meniki esa Gapiring v2 orqali dramatik ohangda bitta audio trekka qo‘shildi.",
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
    const nonEmpty = lines.filter((l) => l.text.trim());
    if (nonEmpty.length === 0) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.dialogue({
        lines: nonEmpty.map(({ speaker, voiceId, emotion, text, pauseAfterMs }) => ({
          speaker,
          voiceId,
          emotion,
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
            Gapiring v2 va Navoiy TTS ovozlarini bitta trekda aralashtirib yig‘ing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            onClick={applyDramaPreset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E85D2F]/35 bg-[#E85D2F]/10 hover:bg-[#E85D2F]/20 text-[12px] text-[#F5B097] cursor-pointer transition"
          >
            Drama sahna
          </button>
          <button
            onClick={applyMixPreset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.07] text-[12px] text-zinc-300 cursor-pointer transition"
          >
            <Shuffle className="h-3.5 w-3.5 text-[#E85D2F]" /> Mix namuna
          </button>
          <button
            onClick={addLine}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-[12px] font-medium text-white cursor-pointer transition"
          >
            <Plus className="h-3.5 w-3.5" /> Qator qo‘shish
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-[#111113] divide-y divide-white/[0.06] overflow-hidden">
        {lines.map((line, idx) => {
          const lineVoice = voices.find((v) => v.id === line.voiceId);
          const isNavoiy = lineVoice?.provider === "hf_space";
          return (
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
                    {voices
                      .filter((v) => v.provider === "gapiring")
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.styleLabelUz}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Navoiy TTS — O‘zbekcha (GPU)">
                    {voices
                      .filter((v) => v.provider === "hf_space")
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.gender === "female" ? "Qiz bola" : "Erkak"}
                        </option>
                      ))}
                  </optgroup>
                </select>
                <select
                  value={line.emotion}
                  onChange={(e) => updateLine(line.id, { emotion: e.target.value })}
                  className="rounded-md border border-white/[0.08] bg-[#0B0B0C] px-2 py-1.5 text-[11.5px] text-zinc-200 focus:outline-none focus:border-white/25"
                  title="Qator hissiyoti"
                >
                  {isNavoiy ? (
                    <optgroup label="Navoiy TTS (GPU)">
                      <option value="warm">Iliq / Mehribon</option>
                      <option value="calm">Sokin</option>
                      <option value="happy">Xursand</option>
                      <option value="excited">Jo‘shqin</option>
                      <option value="drama">Drama</option>
                      <option value="sad">Xafa / Tragik</option>
                      <option value="angry">Jahldor</option>
                      <option value="surprised">Hayratda</option>
                      <option value="whisper">Pichirlab</option>
                      <option value="worried">Xavotirli / Sirli</option>
                      <option value="tired">Charchagan</option>
                      <option value="sceptical">Shubhali</option>
                    </optgroup>
                  ) : (
                    <>
                      <optgroup label="Asl xarakter">
                        <option value="neutral">Asl xarakter</option>
                      </optgroup>
                      <optgroup label="Drama & Kino">
                        <option value="drama">Drama / Kino</option>
                        <option value="storyteller">Hikoyachi / Ertak</option>
                        <option value="heroic">Qahramonona / Epik</option>
                        <option value="monologue">Monolog</option>
                        <option value="suspense">Sirli / Tarang</option>
                        <option value="heartbroken">Tragik / Ezilib</option>
                        <option value="romantic">Romantik</option>
                        <option value="fearful">Qo‘rquv</option>
                        <option value="sceptical">Shubhali</option>
                      </optgroup>
                      <optgroup label="Asosiy">
                        <option value="warm">Iliq</option>
                        <option value="happy">Xursand</option>
                        <option value="calm">Sokin</option>
                        <option value="serious">Jiddiy</option>
                        <option value="empathetic">Hamdart</option>
                        <option value="persuasive">Ishontiruvchi</option>
                        <option value="excited">Jo‘shqin</option>
                        <option value="whisper">Mayin / Yumshoq</option>
                      </optgroup>
                      <optgroup label="Jonli hissiyotlar">
                        <option value="laughs">Kulib</option>
                        <option value="joking">Hazilkash</option>
                        <option value="curious">Qiziquvchan</option>
                        <option value="grateful">Minnatdor</option>
                        <option value="surprised">Hayratda</option>
                        <option value="worried">Xavotirli</option>
                        <option value="sad">Xafa</option>
                        <option value="tired">Charchagan</option>
                        <option value="confused">Hayron</option>
                        <option value="hurried">Shoshilib</option>
                        <option value="irritated">Asabiy</option>
                        <option value="angry">Jahldor</option>
                        <option value="elderly">Keksa (ovoz o‘zgaradi)</option>
                      </optgroup>
                    </>
                  )}
                </select>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono uppercase tracking-[0.06em] ${
                    isNavoiy
                      ? "border-[#E85D2F]/35 bg-[#E85D2F]/10 text-[#F2A081]"
                      : "border-white/[0.08] bg-white/[0.03] text-zinc-400"
                  }`}
                >
                  {isNavoiy ? "Navoiy" : "Gapiring"}
                </span>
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
          );
        })}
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
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F4F4F5] hover:bg-white text-[#09090B] text-[13px] font-semibold disabled:opacity-40 cursor-pointer transition tabular-nums"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Yaratilmoqda · {elapsedSec.toFixed(1)}s
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              Dialog audio yaratish
            </>
          )}
        </button>
      </div>

      {audio && (
        <div className="rounded-xl border border-white/[0.08] overflow-hidden bg-[#0E0E10]">
          <AudioPlayer item={audio} />
          {audio.lineDetails && audio.lineDetails.length > 0 && (
            <div className="px-4 sm:px-6 py-2.5 border-t border-white/[0.06] flex flex-wrap gap-1.5">
              {audio.lineDetails.map((d, i) => (
                <span
                  key={`${d.voiceId}-${i}`}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/[0.03] border border-white/[0.07] text-[10.5px] font-mono text-zinc-400"
                >
                  <span className="text-zinc-200">{d.speaker || d.voiceName}</span>
                  <span>→</span>
                  <span className={d.providerUsed === "hf_space" ? "text-[#F2A081]" : "text-emerald-300/90"}>
                    {d.providerUsed === "hf_space" ? "Navoiy" : "Gapiring"}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
