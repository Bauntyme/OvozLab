import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { RuleItem } from "../types";

export function DictionaryPage() {
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [pattern, setPattern] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);

  const load = async () => {
    const res = await api.dictionary();
    setRules(res.rules);
  };

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pattern.trim() || !replacement.trim()) return;
    await api.addRule({ pattern: pattern.trim(), replacement: replacement.trim(), caseSensitive });
    setPattern("");
    setReplacement("");
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.06] pb-5">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">Talaffuz lug‘ati</h2>
        <p className="text-[13px] text-zinc-400 mt-1">
          Maxsus so‘zlar, brendlar va qisqartmalarning aniq o‘qilish qoidalari
        </p>
      </div>

      <form
        onSubmit={add}
        className="rounded-xl border border-white/[0.07] bg-[#111113] p-4 flex flex-wrap items-center gap-3"
      >
        <input
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder="Matndagi so‘z (masalan: TTA)"
          className="flex-1 min-w-[160px] rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
        />
        <input
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder="Qanday o‘qilsin (masalan: te te a)"
          className="flex-1 min-w-[180px] rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
        />
        <label className="flex items-center gap-2 text-[12px] text-zinc-400 cursor-pointer">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => setCaseSensitive(e.target.checked)}
            className="accent-[#F4F4F5]"
          />
          Katta/kichik harf
        </label>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F4F4F5] hover:bg-white text-[12.5px] font-semibold text-[#09090B] cursor-pointer transition"
        >
          <Plus className="h-3.5 w-3.5" /> Qo‘shish
        </button>
      </form>

      <div className="rounded-xl border border-white/[0.07] bg-[#111113] divide-y divide-white/[0.06]">
        {rules.length === 0 && (
          <div className="p-8 text-center text-[13px] text-zinc-500">
            Hozircha maxsus qoida yo‘q. Standart qisqartmalar (O‘zR, AI, API, PDF) avtomatik ishlaydi.
          </div>
        )}
        {rules.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="text-[13px] font-mono">
              <span className="text-zinc-100">{r.pattern}</span>
              <span className="text-zinc-600 mx-2.5">→</span>
              <span className="text-[#E85D2F]">{r.replacement}</span>
            </div>
            <button
              onClick={async () => {
                await api.deleteRule(r.id);
                await load();
              }}
              className="p-1.5 rounded-md text-zinc-600 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
