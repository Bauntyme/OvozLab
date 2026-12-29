import { Check, Sparkles } from "lucide-react";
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
      className={`rounded-2xl border p-4 transition-all cursor-pointer ${
        selected
          ? "border-violet-500/70 bg-violet-500/10 shadow-lg shadow-violet-500/10"
          : "border-white/8 bg-[#11151e]/80 hover:border-white/20 hover:bg-[#141925]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center font-bold text-sm ${
              isFemale
                ? "bg-gradient-to-br from-fuchsia-500/30 to-violet-500/30 text-fuchsia-200 border border-fuchsia-400/30"
                : "bg-gradient-to-br from-teal-500/30 to-sky-500/30 text-teal-200 border border-teal-400/30"
            }`}
          >
            {voice.name.charAt(0)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-sm text-white truncate">{voice.name}</span>
              {selected && <Check className="h-3.5 w-3.5 text-violet-300" />}
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span
                className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                  isFemale
                    ? "bg-fuchsia-500/15 text-fuchsia-300"
                    : "bg-teal-500/15 text-teal-300"
                }`}
              >
                {isFemale ? "Qiz bola / Ayol" : "O‘g‘il bola / Erkak"}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/8 text-zinc-300">
                {voice.styleLabelUz}
              </span>
              {voice.supportsEmotions && (
                <span className="inline-flex items-center gap-0.5 text-[10px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300">
                  <Sparkles className="h-2.5 w-2.5" /> Hissiyot
                </span>
              )}
            </div>
          </div>
        </div>
        {actionSlot}
      </div>

      <p className="text-xs text-zinc-400 mt-3 leading-relaxed">{voice.descriptionUz}</p>
      <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-white/6 text-[11px] font-mono text-zinc-500">
        <span>{voice.provider}</span>
        <span>{voice.languages.join(", ").toUpperCase()}</span>
      </div>
    </div>
  );
}
