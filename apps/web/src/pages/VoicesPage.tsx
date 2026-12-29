import { useState } from "react";
import { Loader2, Play, Trash2, UploadCloud } from "lucide-react";
import { api } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import { VoiceCard } from "../components/VoiceCard";
import type { GenerationItem, VoiceGender, VoiceInfo } from "../types";

interface VoicesPageProps {
  voices: VoiceInfo[];
  onRefresh: () => void;
}

export function VoicesPage({ voices, onRefresh }: VoicesPageProps) {
  const [filter, setFilter] = useState<"all" | "female" | "male" | "cloned">("all");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [previewAudio, setPreviewAudio] = useState<GenerationItem | null>(null);

  const [name, setName] = useState("");
  const [gender, setGender] = useState<VoiceGender>("female");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");

  const filtered = voices.filter((v) => {
    if (filter === "female") return v.gender === "female";
    if (filter === "male") return v.gender === "male";
    if (filter === "cloned") return v.isCloned;
    return true;
  });

  const testVoice = async (voice: VoiceInfo) => {
    setTestingId(voice.id);
    setMsg("");
    try {
      const text =
        voice.gender === "female"
          ? `Salom! Mening ismim ${voice.name.split(" ")[0]}. Men o‘zbek tilida tiniq gapiraman.`
          : `Assalomu alaykum! Men ${voice.name.split(" ")[0]}. OvozLab bilan matnni nutqqa aylantiring.`;
      const res = await api.synthesize({
        text,
        voiceId: voice.id,
        provider: "auto",
        emotion: "warm",
        speed: 1.0,
        format: "mp3",
        normalizeText: true,
        scriptMode: "auto",
        pauseScale: 1.0,
      });
      setPreviewAudio(res);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Sinov xatosi");
    } finally {
      setTestingId(null);
    }
  };

  const uploadClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !name.trim() || !consent) return;
    setUploading(true);
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("gender", gender);
      fd.append("description", description.trim());
      fd.append("consentConfirmed", "true");
      fd.append("audio", file);
      await api.cloneVoice(fd);
      setName("");
      setDescription("");
      setFile(null);
      setConsent(false);
      setMsg("Ovoz muvaffaqiyatli saqlandi! HF ZeroGPU Space ulanganda shu ovozda gapiradi.");
      onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Yuklash xatosi");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Ovozlar kutubxonasi</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Qiz bola (Madina, Malika, Nigora, Nilufar, Sevara) va erkak (Sardor, Bobur, Davron) ovozlari
          </p>
        </div>

        <div className="flex gap-1.5 bg-white/5 p-1 rounded-xl text-xs">
          {(
            [
              ["all", "Hammasi"],
              ["female", "Qiz bola / Ayol"],
              ["male", "Erkak"],
              ["cloned", "Klonlangan"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                filter === id ? "bg-violet-500/30 text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <AudioPlayer item={previewAudio} />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((voice) => (
          <VoiceCard
            key={voice.id}
            voice={voice}
            onSelect={() => undefined}
            actionSlot={
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    testVoice(voice);
                  }}
                  disabled={testingId === voice.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-violet-500/25 text-xs text-white cursor-pointer"
                >
                  {testingId === voice.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3" />
                  )}
                  Sinov
                </button>
                {voice.isCloned && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteVoice(voice.id);
                      onRefresh();
                    }}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            }
          />
        ))}
      </div>

      {/* Clone Upload */}
      <form
        onSubmit={uploadClone}
        className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-5 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <UploadCloud className="h-5 w-5 text-violet-400" />
          <div>
            <h3 className="text-sm font-semibold text-white">Yangi ovoz klonlash (HF ZeroGPU)</h3>
            <p className="text-xs text-zinc-400">
              Robot ovoz chiqmasligi uchun sun’iy audio emas, telefonda/diktofonda shovqinsiz yozilgan 10–25 soniyalik <b>haqiqiy odam ovozi</b> yuklang (rozilik bilan!).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Ovoz nomi (masalan: Gulnora)"
            className="rounded-xl border border-white/10 bg-[#090c13] px-3 py-2.5 text-sm text-white"
          />
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as VoiceGender)}
            className="rounded-xl border border-white/10 bg-[#090c13] px-3 py-2.5 text-sm text-white"
          >
            <option value="female">Qiz bola / Ayol</option>
            <option value="male">O‘g‘il bola / Erkak</option>
          </select>
          <input
            type="file"
            accept="audio/*"
            required
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="rounded-xl border border-white/10 bg-[#090c13] px-3 py-2 text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-500/20 file:px-3 file:py-1 file:text-violet-200"
          />
        </div>

        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Qisqa izoh (ixtiyoriy)"
          className="w-full rounded-xl border border-white/10 bg-[#090c13] px-3 py-2 text-sm text-white"
        />

        <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="accent-violet-500"
          />
          <span>Bu ovoz menga tegishli yoki egasidan rasmiy rozilik olingan.</span>
        </label>

        {msg && <div className="text-xs text-teal-300">{msg}</div>}

        <button
          type="submit"
          disabled={uploading || !consent || !file || !name.trim()}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
        >
          {uploading ? "Yuklanmoqda..." : "Ovozni saqlash"}
        </button>
      </form>
    </div>
  );
}
