import { Check } from "lucide-react";
import type { VoiceInfo } from "../types";

interface VoiceCardProps {
  voice: VoiceInfo;
  selected?: boolean;
  onSelect: () => void;
  actionSlot?: React.ReactNode;
}

export function VoiceCard({ voice, selected, onSelect, actionSlot }: VoiceCardProps) {
  const isFemale = voice.gender === "female";

  return (
    <div
      onClick={onSelect}
      className={`rounded-xl border p-4 transition-colors cursor-pointer flex flex-col ${
        selected
          ? "border-[#E85D2F]/60 bg-[#151518]"
          : "border-white/[0.07] bg-[#111113] hover:border-white/[0.15] hover:bg-[#141417]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-9 w-9 shrink-0 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center font-mono text-xs font-medium text-zinc-200">
            {voice.name.slice(0, 2).toUpperCase()}
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#111113] ${
                isFemale ? "bg-[#D99B8A]" : "bg-[#7FA1BD]"
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-[13px] text-white truncate">{voice.name}</span>
              {selected && <Check className="h-3.5 w-3.5 text-[#E85D2F] shrink-0" />}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
              {isFemale ? "Ayol / Qiz" : "Erkak"} · {voice.styleLabelUz.replace(/\s*\(Navoiy GPU\)/i, "")}
            </div>
          </div>
        </div>
        {actionSlot}
      </div>

      <p className="text-[12px] text-zinc-400 mt-3 leading-relaxed flex-1">{voice.descriptionUz}</p>
      <div className="flex items-center justify-between mt-3.5 pt-2.5 border-t border-white/[0.06] text-[10px] font-mono uppercase tracking-[0.06em] text-zinc-500">
        <span>
          {voice.isCloned
            ? "Cloned · GPU"
            : voice.provider === "gapiring"
              ? "Gapiring · 24/7 CPU"
              : voice.provider === "kittentts"
                ? "KittenTTS 2"
                : voice.provider === "hf_space"
                  ? "Navoiy GPU"
                  : "ElevenLabs"}
        </span>
        <span>{voice.languages.join(" / ")}</span>
      </div>
    </div>
  );
}
