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
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-white">O‘zbekcha Talaffuz Lug‘ati</h2>
        <p className="text-sm text-zinc-400 mt-0.5">
          Maxsus so‘zlar, brendlar va qisqartmalarni AI qanday talaffuz qilishini belgilang
        </p>
      </div>

      <form
        onSubmit={add}
        className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-4 flex flex-wrap items-center gap-3"
      >
        <input
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder="Matndagi so‘z (masalan: TTA)"
          className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#090c13] px-3 py-2.5 text-sm text-white"
        />
        <input
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder="Qanday o‘qilsin (masalan: te te a)"
          className="flex-1 min-w-[180px] rounded-xl border border-white/10 bg-[#090c13] px-3 py-2.5 text-sm text-white"
        />
        <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => setCaseSensitive(e.target.checked)}
            className="accent-violet-500"
          />
          Katta/kichik harf
        </label>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Qo‘shish
        </button>
      </form>

      <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 divide-y divide-white/6">
        {rules.length === 0 && (
          <div className="p-6 text-center text-sm text-zinc-500">
            Hozircha maxsus qoida yo‘q. (Standart qoidalar — O‘zR, AI, API, PDF, va h.k. — avtomatik ishlaydi!)
          </div>
        )}
        {rules.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="text-sm font-mono">
              <span className="text-violet-300">{r.pattern}</span>
              <span className="text-zinc-500 mx-2">→</span>
              <span className="text-teal-300">{r.replacement}</span>
            </div>
            <button
              onClick={async () => {
                await api.deleteRule(r.id);
                await load();
              }}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
