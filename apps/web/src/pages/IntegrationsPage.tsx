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
  const [keyName, setKeyName] = useState("");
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
      <div className="border-b border-white/[0.06] pb-5">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">ChatGPT & MCP</h2>
        <p className="text-[13px] text-zinc-400 mt-1">
          Streamable HTTP MCP, OpenAPI 3.1 va shaxsiy API kalitlar boshqaruvi
        </p>
      </div>

      {/* System Status */}
      {meta && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {meta.providers.map((p) => (
            <div key={p.id} className="rounded-xl border border-white/[0.07] bg-[#111113] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-white">{p.name}</span>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.06em] text-zinc-400">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      p.configured ? "bg-emerald-400" : "bg-zinc-600"
                    }`}
                  />
                  {p.configured ? "Faol" : "Ulanmagan"}
                </span>
              </div>
              <p className="text-[12px] text-zinc-400 leading-relaxed">{p.descriptionUz}</p>
              <div className="text-[11px] font-mono text-zinc-500 pt-1">{p.costLabelUz}</div>
            </div>
          ))}
        </div>
      )}

      {/* Endpoints */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-5 space-y-4">
        <h3 className="text-[13px] font-semibold text-white">Ulash manzillari</h3>

        {[
          { label: "MCP Streamable HTTP URL (ChatGPT Connector)", key: "mcp", val: meta?.mcpUrl || "" },
          { label: "OpenAPI 3.1 Schema (Custom GPT Actions)", key: "oas", val: meta?.openApiUrl || "" },
        ].map((row) => (
          <div key={row.key} className="space-y-1.5">
            <div className="text-[11px] text-zinc-500">{row.label}</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border border-white/[0.07] bg-[#0B0B0C] px-3 py-2 text-[12px] font-mono text-zinc-200 truncate">
                {row.val}
              </code>
              <button
                onClick={() => copy(row.key, row.val)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.09] bg-white/[0.04] hover:bg-white/[0.09] text-[12px] text-zinc-100 cursor-pointer transition shrink-0"
              >
                {copied === row.key ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-zinc-400" />}
                {copied === row.key ? "Nusxalandi" : "Nusxa"}
              </button>
            </div>
          </div>
        ))}

        <div className="border-t border-white/[0.06] pt-4 text-[12px] text-zinc-400 leading-relaxed space-y-2">
          <div className="space-y-1">
            <div className="text-zinc-200 font-medium">ChatGPT’ga ulash (3 qadam):</div>
            <div>1. <span className="text-zinc-300">Settings → Apps / Connectors → Add custom MCP server</span> bo‘limini oching.</div>
            <div>2. URL sifatida yuqoridagi <code className="font-mono text-zinc-200">/mcp</code> manzilini qo‘ying va Auth: <code className="font-mono text-zinc-200">OAuth</code> tanlang.</div>
            <div>3. Google akkauntingiz bilan tasdiqlang — tayyor.</div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0B0B0C] px-3 py-2.5">
            <span className="text-[11.5px] font-mono text-zinc-300">
              “Mix dialog qil: bolaniki Umid (Navoiy), qizniki Laylo (Gapiring) bo‘lsin.”
            </span>
            <button
              onClick={() =>
                copy(
                  "mixprompt",
                  "Mix dialog qil: bolaniki Umid (Navoiy), qizniki Laylo (Gapiring) bo'lsin."
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-zinc-200 cursor-pointer shrink-0 transition"
            >
              {copied === "mixprompt" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-zinc-400" />
              )}
              {copied === "mixprompt" ? "Nusxalandi" : "Sinov prompt"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E85D2F]/25 bg-[#E85D2F]/5 px-3 py-2.5">
            <span className="text-[11.5px] font-mono text-zinc-200">
              “Dramalik qilib o‘qi: tungi shahar jimjit edi... bu oxirgi imkoniyat!”
            </span>
            <button
              onClick={() =>
                copy(
                  "dramaprompt",
                  "Gapiring ovozida dramalik qilib o'qi (emotion='drama'): Tungi shahar jimjit edi... bu oxirgi imkoniyat!"
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E85D2F]/35 bg-[#E85D2F]/15 hover:bg-[#E85D2F]/25 text-[11px] text-[#F5B097] cursor-pointer shrink-0 transition"
            >
              {copied === "dramaprompt" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copied === "dramaprompt" ? "Nusxalandi" : "Drama prompt"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2.5">
            <span className="text-[11.5px] font-mono text-zinc-200">
              “Shu matnni o‘qib, mos joyiga o‘zing mem qo‘y (yoki oxiriga Dexter meme / vine boom).”
            </span>
            <button
              onClick={() =>
                copy(
                  "memeprompt",
                  "Shu matnni OvozLab Gapiring ovozida o'qib, eng mos joylariga o'zing mem qo'y (synthesize_with_memes, autoPlace=true): Bugun loyiha tayyor deb o'yladik. Keyin birdan server o'chib qoldi! Lekin 5 daqiqada tuzatdik!"
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-zinc-200 cursor-pointer shrink-0 transition"
            >
              {copied === "memeprompt" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-zinc-400" />
              )}
              {copied === "memeprompt" ? "Nusxalandi" : "Memlar prompt"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2.5">
            <span className="text-[11.5px] font-mono text-zinc-200">
              “build_meme_timeline bilan 3.2s vine boom, 14.5s bruh, 24.4s dexter meme — 1 ta MP3 qil.”
            </span>
            <button
              onClick={() =>
                copy(
                  "tlprompt",
                  "OvozLab build_meme_timeline tool'i bilan 30 soniyalik video uchun 1 ta sinxron MP3 trek yarat: 3.2s vine boom, 14.5s bruh, 24.4s Dexter meme."
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-zinc-200 cursor-pointer shrink-0 transition"
            >
              {copied === "tlprompt" ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3 text-zinc-400" />
              )}
              {copied === "tlprompt" ? "Nusxalandi" : "Timeline prompt"}
            </button>
          </div>
        </div>
      </div>

      {/* API Keys */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-zinc-400" />
          <h3 className="text-[13px] font-semibold text-white">Bearer API kalitlar</h3>
        </div>

        <form onSubmit={createKey} className="flex flex-wrap gap-2">
          <input
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="Kalit nomi (masalan: ChatGPT)"
            className="flex-1 min-w-[200px] rounded-lg border border-white/[0.08] bg-[#0B0B0C] px-3 py-2 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/25"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F4F4F5] hover:bg-white text-[12.5px] font-semibold text-[#09090B] cursor-pointer transition"
          >
            <Plus className="h-3.5 w-3.5" /> Kalit yaratish
          </button>
        </form>

        {newRawKey && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
            <div className="text-[12px] text-emerald-200 font-medium">
              Bu kalit faqat bir marta ko‘rsatiladi — hoziroq saqlab oling.
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-[12px] font-mono text-white break-all">{newRawKey}</code>
              <button
                onClick={() => copy("newkey", newRawKey)}
                className="px-3 py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-medium text-emerald-100 cursor-pointer shrink-0"
              >
                {copied === "newkey" ? "Nusxalandi" : "Nusxa"}
              </button>
            </div>
          </div>
        )}

        <div className="divide-y divide-white/[0.06]">
          {keys.length === 0 && (
            <div className="py-3 text-[12px] text-zinc-500">Hozircha API kalit yo‘q.</div>
          )}
          {keys.map((k) => (
            <div key={k.id} className="flex items-center justify-between py-2.5 text-[12px]">
              <div>
                <span className="font-medium text-zinc-100">{k.name}</span>
                <span className="ml-2.5 font-mono text-zinc-500">{k.prefix}</span>
              </div>
              <button
                onClick={async () => {
                  await api.deleteKey(k.id);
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

      {/* Audit Log */}
      <div className="rounded-xl border border-white/[0.07] bg-[#111113] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06]">
          <h3 className="text-[13px] font-semibold text-white">Oxirgi harakatlar</h3>
        </div>
        <div className="divide-y divide-white/[0.05] max-h-72 overflow-y-auto">
          {logs.length === 0 && (
            <div className="p-5 text-[12px] text-zinc-500">Hozircha yozuv yo‘q.</div>
          )}
          {logs.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] px-5 py-2.5 font-mono"
            >
              <div className="min-w-0">
                <span className="text-[#E85D2F] uppercase">{l.source}</span>
                <span className="text-zinc-600 mx-2">·</span>
                <span className="text-zinc-200">{l.action}</span>
                <span className="text-zinc-500 ml-2">{l.detail}</span>
              </div>
              <span className="text-[10.5px] tabular-nums text-zinc-600 shrink-0">
                {new Date(l.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
