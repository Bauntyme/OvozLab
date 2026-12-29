import { useState } from "react";
import { Loader2, Play, Trash2, Upload } from "lucide-react";
import { api } from "../api";
import { AudioPlayer } from "../components/AudioPlayer";
import { VoiceCard } from "../components/VoiceCard";
import type { GenerationItem, VoiceGender, VoiceInfo } from "../types";

interface VoicesPageProps {
  voices: VoiceInfo[];
  onRefresh: () => void;
  onUseVoice?: (voice: VoiceInfo) => void;
}

export function VoicesPage({ voices, onRefresh, onUseVoice }: VoicesPageProps) {
  const [catalog, setCatalog] = useState<"gapiring_uz" | "navoiy_uz" | "cloned">("gapiring_uz");
  const [filter, setFilter] = useState<"all" | "female" | "male">("all");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [previewAudio, setPreviewAudio] = useState<GenerationItem | null>(null);

  const [name, setName] = useState("");
  const [gender, setGender] = useState<VoiceGender>("female");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgTone, setMsgTone] = useState<"ok" | "error">("ok");

  const filtered = voices.filter((v) => {
    if (catalog === "cloned") {
      if (!v.isCloned) return false;
    } else if (catalog === "navoiy_uz") {
      if (v.provider !== "hf_space" || v.isCloned) return false;
    } else {
      if (v.provider !== "gapiring") return false;
    }
    if (filter === "female") return v.gender === "female";
    if (filter === "male") return v.gender === "male";
    return true;
  });

  const sampleTextFor = (voice: VoiceInfo): string => {
    if (voice.provider === "gapiring") {
      return voice.gender === "male"
        ? "Assalomu alaykum. Bugun O‘zbekiston bo‘ylab eng muhim yangiliklar va texnologik loyihalarni ko‘rib chiqamiz."
        : "Assalomu alaykum. OvozLab studiyasi orqali o‘zbek tilida tiniq va jiddiy nutq yaratishingiz mumkin.";
    }
    return voice.gender === "female"
      ? `Salom! Mening ismim ${voice.name.split(" ")[0]}. Men o‘zbek tilida tiniq gapiraman.`
      : `Assalomu alaykum! Men ${voice.name.split(" ")[0]}. OvozLab bilan matnni nutqqa aylantiring.`;
  };

  const testVoice = async (voice: VoiceInfo) => {
    setTestingId(voice.id);
    setMsg("");
    try {
      const res = await api.synthesize({
        text: sampleTextFor(voice),
        voiceId: voice.id,
        provider: voice.provider,
        emotion: voice.provider === "gapiring" ? "serious" : "warm",
        speed: 1.0,
        format: "mp3",
        normalizeText: true,
        scriptMode: "auto",
        pauseScale: 1.0,
      });
      setPreviewAudio(res);
    } catch (err) {
      setMsgTone("error");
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
      setMsgTone("ok");
      setMsg("Ovoz muvaffaqiyatli saqlandi.");
      onRefresh();
    } catch (err) {
      setMsgTone("error");
      setMsg(err instanceof Error ? err.message : "Yuklash xatosi");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">Ovozlar katalogi</h2>
          <p className="text-[13px] text-zinc-400 mt-1">
            {catalog === "gapiring_uz"
              ? "Gapiring v2 — o‘zbekcha 24/7 CPU katalog (Colab shart emas, jiddiy diktor va audiokitob)"
              : catalog === "cloned"
                ? "Rozilik bilan yuklangan shaxsiy klonlangan ovozlar (Navoiy GPU)"
                : "Navoiy TTS GPU — o‘zbekcha hissiyotli va klonlash katalogi"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap bg-[#161618] p-0.5 rounded-md border border-white/[0.06] text-[11px]">
            {(
              [
                ["gapiring_uz", "Gapiring (24/7)"],
                ["navoiy_uz", "Navoiy (GPU)"],
                ["cloned", "Klonlangan"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setCatalog(id)}
                className={`px-3 py-1 rounded transition cursor-pointer ${
                  catalog === id ? "bg-[#F4F4F5] text-[#09090B] font-medium" : "text-zinc-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex bg-[#161618] p-0.5 rounded-md border border-white/[0.06] text-[11px]">
            {(
              [
                ["all", "Barchasi"],
                ["female", "Ayol"],
                ["male", "Erkak"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={`px-2.5 py-1 rounded transition cursor-pointer ${
                  filter === id ? "bg-white/[0.12] text-white font-medium" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {msg && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-[12px] font-mono ${
            msgTone === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {msg}
        </div>
      )}

      {previewAudio && (
        <div className="rounded-xl border border-white/[0.08] overflow-hidden">
          <AudioPlayer item={previewAudio} />
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {filtered.map((voice) => (
          <VoiceCard
            key={voice.id}
            voice={voice}
            onSelect={() => onUseVoice?.(voice)}
            actionSlot={
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    testVoice(voice);
                  }}
                  disabled={testingId === voice.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.09] text-[11px] font-medium text-zinc-200 cursor-pointer transition"
                >
                  {testingId === voice.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-2.5 w-2.5 fill-current" />
                  )}
                  Sinov
                </button>
                {onUseVoice && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUseVoice(voice);
                    }}
                    className="px-2 py-1 rounded-md border border-white/[0.08] bg-white/[0.06] hover:bg-[#F4F4F5] hover:text-[#09090B] text-[11px] font-medium text-zinc-200 cursor-pointer transition"
                  >
                    Ishlatish
                  </button>
                )}
                {voice.isCloned && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteVoice(voice.id);
                      onRefresh();
                    }}
                    className="p-1.5 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition"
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
        className="rounded-xl border border-white/[0.07] bg-[#111113] p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 shrink-0 rounded-lg border border-white/[0.08] bg-[#18181B] flex items-center justify-center text-zinc-300">
            <Upload className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-white">Yangi ovoz klonlash</h3>
            <p className="text-[12px] text-zinc-400 mt-0.5 leading-relaxed">
              Tabiiy natija uchun shovqinsiz yozilgan 10–25 soniyalik haqiqiy inson ovozini yuklang (egasi roziligi bilan).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Ovoz nomi (masalan: Gulnora)"
            className="rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
          />
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as VoiceGender)}
            className="rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white focus:outline-none"
          >
            <option value="female">Qiz bola / Ayol</option>
            <option value="male">Erkak</option>
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-dashed border-white/[0.15] hover:border-white/[0.3] bg-[#0B0B0C] px-3 py-2 text-[12px] text-zinc-300 cursor-pointer transition min-w-0">
            <Upload className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
            <span className="truncate">{file ? file.name : "Audio namuna tanlash (.wav/.mp3)"}</span>
            <input
              type="file"
              accept="audio/*"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="sr-only"
            />
          </label>
        </div>

        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Qisqa izoh (ixtiyoriy)"
          className="w-full rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
        />

        <label className="flex items-center gap-2.5 text-[12px] text-zinc-400 cursor-pointer">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="accent-[#F4F4F5]"
          />
          <span>Bu ovoz menga tegishli yoki egasidan rasmiy rozilik olingan.</span>
        </label>

        <button
          type="submit"
          disabled={uploading || !consent || !file || !name.trim()}
          className="px-4 py-2 rounded-lg bg-[#F4F4F5] hover:bg-white text-[#09090B] text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer transition"
        >
          {uploading ? "Yuklanmoqda..." : "Ovozni saqlash"}
        </button>
      </form>
    </div>
  );
}
