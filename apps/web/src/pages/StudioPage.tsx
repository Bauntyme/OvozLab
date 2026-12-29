import { useState } from "react";
import {
  Eye,
  Languages,
  Loader2,
  Sparkles,
  Wand2,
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
  "[iliq] Assalomu alaykum! 2026-yil 29-dekabr soat 15:30 da O‘zR bo‘ylab $1,250.50 qiymatdagi AI loyihamiz ishga tushdi. [pauza: 0.7s] Natijalar 50% tezroq bo‘lishi kutilmoqda; biroq, avval sinovdan o‘tkazamiz!";

interface StudioPageProps {
  voices: VoiceInfo[];
  providers: ProviderStatus[];
  audioTags: AudioTagItem[];
  onGenerated: (item: GenerationItem) => void;
  latestAudio: GenerationItem | null;
}

export function StudioPage({
  voices,
  providers,
  audioTags,
  onGenerated,
  latestAudio,
}: StudioPageProps) {
  const [text, setText] = useState(
    "Assalomu alaykum! Men OvozLab — o‘zbek tilida tiniq, ravon va tabiiy gapiruvchi ovoz studiyasiman."
  );
  const [voiceId, setVoiceId] = useState<string>(voices[0]?.id || "uz-madina");
  const [genderFilter, setGenderFilter] = useState<"all" | "female" | "male">("all");
  const [provider, setProvider] = useState<ProviderId>("auto");
  const [model, setModel] = useState("eleven_v4");
  const [emotion, setEmotion] = useState("warm");
  const [speed, setSpeed] = useState(1.0);
  const [pauseScale, setPauseScale] = useState(1.0);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [scriptMode, setScriptMode] = useState<"auto" | "latin" | "cyrillic">("auto");
  const [normalizeText, setNormalizeText] = useState(true);

  const [loading, setLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<NormalizeResult | null>(null);
  const [error, setError] = useState("");

  const filteredVoices = voices.filter((v) =>
    genderFilter === "all" ? true : v.gender === genderFilter
  );
  const selectedVoice = voices.find((v) => v.id === voiceId) ?? voices[0];

  const insertAtEnd = (snippet: string) => {
    setText((prev) => (prev.endsWith(" ") || !prev ? `${prev}${snippet}` : `${prev} ${snippet}`));
  };

  const handlePreview = async () => {
    if (!text.trim()) return;
    setPreviewLoading(true);
    setError("");
    try {
      const res = await api.normalize(text, scriptMode, pauseScale);
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview xatosi");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError("");
    try {
      const item = await api.synthesize({
        text,
        voiceId: selectedVoice?.id || voiceId,
        provider,
        model: provider === "elevenlabs" || selectedVoice?.provider === "elevenlabs" ? model : undefined,
        emotion,
        speed,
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

  const hasHf = providers.some((p) => p.id === "hf_space" && p.configured);
  const hasEl = providers.some((p) => p.id === "elevenlabs" && p.configured);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">TTS Studio</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Lotin/Kirill, sonlar, sanalar va murakkab gaplarni tiniq o‘zbekcha ovozga aylantiring
          </p>
        </div>
        <button
          onClick={() => setText(COMPLEX_SAMPLE)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-200 transition cursor-pointer"
        >
          <Wand2 className="h-3.5 w-3.5 text-teal-400" />
          Murakkab gap namunasi
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Editor */}
        <div className="xl:col-span-8 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 backdrop-blur-xl p-4 sm:p-5 space-y-3.5">
            {/* Helper toolbar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => insertAtEnd("o‘")}
                className="px-2.5 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-mono text-zinc-200 cursor-pointer"
              >
                o‘
              </button>
              <button
                onClick={() => insertAtEnd("g‘")}
                className="px-2.5 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-mono text-zinc-200 cursor-pointer"
              >
                g‘
              </button>
              <button
                onClick={() => insertAtEnd("’")}
                className="px-2.5 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-xs font-mono text-zinc-200 cursor-pointer"
              >
                ’
              </button>
              <span className="h-4 w-px bg-white/10 mx-1" />
              <button
                onClick={() => setText((t) => quickCyrToLat(t))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-500/12 hover:bg-teal-500/20 text-xs text-teal-300 cursor-pointer"
              >
                <Languages className="h-3.5 w-3.5" />
                Kirill → Lotin
              </button>
              <button
                onClick={handlePreview}
                disabled={previewLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/12 hover:bg-violet-500/20 text-xs text-violet-300 cursor-pointer ml-auto"
              >
                {previewLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                Qanday o‘qiydi?
              </button>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              placeholder="O‘zbekcha (lotin yoki kirill) matn kiriting..."
              className="w-full resize-y rounded-xl border border-white/8 bg-[#090c13] p-4 text-sm sm:text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/60"
            />

            {/* Audio tags */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500 mr-1">Hissiyot / Pauza:</span>
              {audioTags.map((t) => (
                <button
                  key={t.tag}
                  onClick={() => insertAtEnd(t.tag)}
                  className="px-2 py-1 rounded-lg border border-white/8 bg-white/4 hover:bg-violet-500/15 hover:border-violet-500/30 text-[11px] text-zinc-300 hover:text-violet-200 transition cursor-pointer"
                >
                  {t.labelUz}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/6">
              <div className="text-xs font-mono text-zinc-400">
                {text.length} belgi • ~{Math.max(1, Math.round(text.length / 13.5))}s taxminan
              </div>

              <button
                onClick={handleGenerate}
                disabled={loading || !text.trim()}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-500 hover:from-violet-500 hover:to-teal-400 text-sm font-semibold text-white shadow-lg shadow-violet-500/25 disabled:opacity-50 transition cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Tayyorlanmoqda...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Ovoz yaratish
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}
          </div>

          {/* Normalization Preview */}
          {preview && (
            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-violet-300">
                  AI aynan shunday o‘qiydi ({preview.chunks.length} bo‘lak • ~{preview.estimatedDurationSec}s)
                </span>
                <button
                  onClick={() => setPreview(null)}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Yopish
                </button>
              </div>
              <p className="text-xs leading-relaxed text-zinc-200 font-mono whitespace-pre-wrap">
                {preview.normalizedText}
              </p>
            </div>
          )}

          {/* Player */}
          <AudioPlayer item={latestAudio} />
        </div>

        {/* Right: Controls */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Ovoz tanlash
                </label>
                <div className="flex gap-1 bg-white/5 p-0.5 rounded-lg text-[10px]">
                  {(
                    [
                      ["all", "Hammasi"],
                      ["female", "Qiz"],
                      ["male", "Erkak"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      onClick={() => setGenderFilter(val)}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                        genderFilter === val
                          ? "bg-violet-500/30 text-white"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredVoices.map((v) => {
                  const active = selectedVoice?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => setVoiceId(v.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                        active
                          ? "border-violet-500/60 bg-violet-500/15"
                          : "border-white/6 bg-white/3 hover:bg-white/6"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{v.name}</div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {v.gender === "female" ? "Qiz bola" : "Erkak"} • {v.styleLabelUz}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                        {v.provider === "hf_space" ? "HF" : v.provider === "elevenlabs" ? "EL" : "Edge"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Dvigatel</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as ProviderId)}
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-2.5 py-2 text-xs text-white"
                >
                  <option value="auto">Avto (Tavsiya)</option>
                  <option value="hf_space">HF ZeroGPU {hasHf ? "✓" : "(ulanmagan)"}</option>
                  <option value="edge_tts">Edge-TTS (Bepul)</option>
                  <option value="elevenlabs">ElevenLabs {hasEl ? "✓" : "(kalitsiz)"}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as AudioFormat)}
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-2.5 py-2 text-xs text-white"
                >
                  <option value="mp3">MP3 (192kbps)</option>
                  <option value="ogg">OGG (Telegram)</option>
                  <option value="wav">WAV (Studio)</option>
                </select>
              </div>
            </div>

            {(provider === "elevenlabs" || selectedVoice?.provider === "elevenlabs") && (
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">ElevenLabs modeli (faqat o‘zbekcha)</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-2.5 py-2 text-xs text-white"
                >
                  <option value="eleven_v4">eleven_v4 (eng tiniq)</option>
                  <option value="eleven_v4_turbo">eleven_v4_turbo (tez)</option>
                  <option value="eleven_v3">eleven_v3</option>
                  <option value="eleven_flash_v2_5">eleven_flash_v2_5</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Hissiyot (HF/EL)</label>
                <select
                  value={emotion}
                  onChange={(e) => setEmotion(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-2.5 py-2 text-xs text-white"
                >
                  <option value="warm">Iliq / Mehribon</option>
                  <option value="happy">Xursand</option>
                  <option value="calm">Sokin</option>
                  <option value="serious">Jiddiy</option>
                  <option value="sad">Xafa</option>
                  <option value="neutral">Oddiy</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Yozuv</label>
                <select
                  value={scriptMode}
                  onChange={(e) => setScriptMode(e.target.value as "auto" | "latin" | "cyrillic")}
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-2.5 py-2 text-xs text-white"
                >
                  <option value="auto">Avto (Lotin)</option>
                  <option value="latin">Lotin</option>
                  <option value="cyrillic">Kirill</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Tezlik</span>
                  <span className="font-mono text-zinc-200">{speed.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Pauza uzunligi</span>
                  <span className="font-mono text-zinc-200">{pauseScale.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.1}
                  value={pauseScale}
                  onChange={(e) => setPauseScale(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-2 border-t border-white/6 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={normalizeText}
                onChange={(e) => setNormalizeText(e.target.checked)}
                className="rounded accent-violet-500"
              />
              <span>Son, sana, valyuta va qisqartmalarni so‘z bilan o‘qish</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
