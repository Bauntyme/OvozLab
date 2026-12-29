import {
  AudioLines,
  BookOpen,
  History,
  LogOut,
  MessagesSquare,
  Mic,
  Plug,
} from "lucide-react";
import { STRINGS, type Lang } from "../i18n";
import type { UserProfile } from "../types";

export type PageId = "studio" | "dialogue" | "voices" | "dictionary" | "history" | "integrations";

interface SidebarProps {
  active: PageId;
  onChange: (page: PageId) => void;
  lang: Lang;
  user: UserProfile | null;
  gpuReady?: boolean;
  onToggleLang: () => void;
  onLogout: () => void;
}

const ITEMS: Array<{ id: PageId; icon: typeof AudioLines }> = [
  { id: "studio", icon: AudioLines },
  { id: "dialogue", icon: MessagesSquare },
  { id: "voices", icon: Mic },
  { id: "dictionary", icon: BookOpen },
  { id: "history", icon: History },
  { id: "integrations", icon: Plug },
];

export function Sidebar({
  active,
  onChange,
  lang,
  user,
  gpuReady = false,
  onToggleLang,
  onLogout,
}: SidebarProps) {
  const t = STRINGS[lang];

  return (
    <>
      <aside className="hidden lg:flex lg:w-[232px] lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen border-r border-white/[0.07] bg-[#0E0E10]">
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/[0.06]">
          <img
            src="/ovozlab-logo.png"
            alt="OvozLab"
            className="h-7 w-7 rounded-md object-cover border border-white/10"
          />
          <div className="min-w-0">
            <div className="text-[14px] font-semibold tracking-[-0.02em] text-white leading-none">
              {t.brand}
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  gpuReady ? "bg-emerald-400" : "bg-zinc-600"
                }`}
              />
              <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-zinc-500">
                {gpuReady ? "24/7 Ready" : "Offline"}
              </span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-2.5 py-4 space-y-0.5 overflow-y-auto">
          <div className="px-2.5 pb-2 text-[10px] font-mono uppercase tracking-[0.1em] text-zinc-600">
            Workspace
          </div>
          {ITEMS.map(({ id, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                onClick={() => onChange(id)}
                className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? "bg-white/[0.07] text-white"
                    : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]"
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#E85D2F]" />
                )}
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-white" : "text-zinc-500"}`} />
                <span className="truncate">{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-2.5 border-t border-white/[0.06] space-y-1">
          {user && (
            <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg">
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="h-7 w-7 rounded-full object-cover border border-white/10 shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="h-7 w-7 rounded-full bg-zinc-800 border border-white/10 text-zinc-200 flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-zinc-100 truncate leading-tight">
                  {user.name}
                </div>
                {user.email && (
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">{user.email}</div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-1 pt-0.5">
            <button
              onClick={onToggleLang}
              className="flex-1 flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11px] font-mono text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] transition cursor-pointer"
            >
              <span>Til</span>
              <span className="text-zinc-200">{lang.toUpperCase()}</span>
            </button>
            <button
              onClick={onLogout}
              title={t.nav.logout}
              className="px-2.5 py-1.5 rounded-md text-zinc-500 hover:text-red-300 hover:bg-red-500/10 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#0E0E10]/95 backdrop-blur-md px-1 py-1.5 flex items-center justify-around">
        {ITEMS.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-md text-[10px] font-medium transition ${
                isActive ? "text-white" : "text-zinc-500"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-[#E85D2F]" : ""}`} />
              <span>{t.nav[id].split(" ")[0]}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
