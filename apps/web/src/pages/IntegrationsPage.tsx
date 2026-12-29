import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { ApiKeyItem, AuditLogItem, ProvidersResponse } from "../types";

interface IntegrationsPageProps {
  meta: ProvidersResponse | null;
}

export function IntegrationsPage({ meta }: IntegrationsPageProps) {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [keyName, setKeyName] = useState("Akamning ChatGPT");
  const [newRawKey, setNewRawKey] = useState("");
  const [copied, setCopied] = useState<string>("");

  const load = async () => {
    const [k, l] = await Promise.all([api.keys(), api.audit()]);
    setKeys(k.keys);
    setLogs(l.logs);
  };

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const copy = (label: string, val: string) => {
    navigator.clipboard.writeText(val).catch(() => undefined);
    setCopied(label);
    setTimeout(() => setCopied(""), 1800);
  };

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.createKey(keyName.trim() || "ChatGPT");
    setNewRawKey(res.apiKey);
    setKeyName("");
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">ChatGPT & MCP Ulash Markazi</h2>
        <p className="text-sm text-zinc-400 mt-0.5">
          Render’dagi bitta HTTPS havola orqali ChatGPT, Custom GPT, Claude va Antigravity’ga ulang
        </p>
      </div>

      {/* System Status */}
      {meta && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {meta.providers.map((p) => (
            <div key={p.id} className="rounded-2xl border border-white/8 bg-[#10141d]/90 p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-semibold text-white">{p.name}</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                    p.configured
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-500/15 text-zinc-400"
                  }`}
                >
                  {p.configured ? "Faol" : "Ulanmagan"}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">{p.descriptionUz}</p>
              <div className="text-[11px] text-violet-300 mt-2 font-mono">{p.costLabelUz}</div>
            </div>
          ))}
        </div>
      )}

      {/* Endpoints */}
      <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white">Ulash havolalari</h3>

        {[
          { label: "MCP Streamable HTTP URL (ChatGPT Plugin)", key: "mcp", val: meta?.mcpUrl || "" },
          { label: "OpenAPI 3.1 Schema (Custom GPT Actions)", key: "oas", val: meta?.openApiUrl || "" },
        ].map((row) => (
          <div key={row.key} className="space-y-1">
            <div className="text-xs text-zinc-400">{row.label}</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-xl border border-white/8 bg-[#090c13] px-3 py-2.5 text-xs font-mono text-teal-300 truncate">
                {row.val}
              </code>
              <button
                onClick={() => copy(row.key, row.val)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-xs text-white cursor-pointer"
              >
                {copied === row.key ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === row.key ? "Nusxalandi" : "Nusxa"}
              </button>
            </div>
          </div>
        ))}

        <div className="rounded-xl bg-violet-500/8 border border-violet-500/20 p-3.5 text-xs text-zinc-300 leading-relaxed space-y-1">
          <div className="font-semibold text-violet-300">ChatGPT’ga ulash (har bir foydalanuvchi uchun 3 qadam):</div>
          <div>1. ChatGPT’da <b>Plugins / Settings → Add custom MCP server</b> bo‘limini oching.</div>
          <div>2. URL sifatida yuqoridagi <b>/mcp</b> manzilini qo‘ying, Auth: <b>OAuth</b> tanlang.</div>
          <div>3. Ochilgan oynada <b>Google bilan kirish</b> (yoki admin parol) orqali ruxsat bering — tayyor! Har kimning audiolari, lug‘ati va kalitlari alohida saqlanadi.</div>
        </div>
      </div>

      {/* API Keys */}
      <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-violet-400" />
          <h3 className="text-sm font-semibold text-white">Bearer API Kalitlar (Custom GPT / OpenAI API / Claude)</h3>
        </div>

        <form onSubmit={createKey} className="flex flex-wrap gap-2">
          <input
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Kalit nomi (masalan: ChatGPT)"
            className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#090c13] px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Kalit yaratish
          </button>
        </form>

        {newRawKey && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
            <div className="text-xs text-emerald-200 font-medium">
              Bu kalit faqat BIR MARTA ko‘rsatiladi — hoziroq saqlab oling!
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs font-mono text-white break-all">{newRawKey}</code>
              <button
                onClick={() => copy("newkey", newRawKey)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/25 text-xs text-emerald-100 cursor-pointer"
              >
                {copied === "newkey" ? "Nusxalandi" : "Nusxa"}
              </button>
            </div>
          </div>
        )}

        <div className="divide-y divide-white/6">
          {keys.length === 0 && (
            <div className="py-3 text-xs text-zinc-500">Hozircha API kalit yo‘q.</div>
          )}
          {keys.map((k) => (
            <div key={k.id} className="flex items-center justify-between py-2.5 text-xs">
              <div>
                <span className="font-medium text-white">{k.name}</span>
                <span className="ml-2 font-mono text-zinc-400">{k.prefix}</span>
              </div>
              <button
                onClick={async () => {
                  await api.deleteKey(k.id);
                  await load();
                }}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-2xl border border-white/10 bg-[#10141d]/90 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Oxirgi harakatlar (MCP / API / Web)</h3>
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {logs.length === 0 && <div className="text-xs text-zinc-500">Hozircha log yo‘q.</div>}
          {logs.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg bg-white/3 px-3 py-2 font-mono"
            >
              <div>
                <span className="text-violet-300 uppercase">[{l.source}]</span>{" "}
                <span className="text-white">{l.action}</span>{" "}
                <span className="text-zinc-400">— {l.detail}</span>
              </div>
              <span className="text-[10px] text-zinc-500">
                {new Date(l.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
