import {
  AudioWaveform,
  BookOpen,
  History,
  LogOut,
  MessagesSquare,
  Mic2,
  PlugZap,
  Sparkles,
} from "lucide-react";
import { STRINGS, type Lang } from "../i18n";
import type { UserProfile } from "../types";

export type PageId = "studio" | "dialogue" | "voices" | "dictionary" | "history" | "integrations";

interface SidebarProps {
  active: PageId;
  onChange: (page: PageId) => void;
  lang: Lang;
  user: UserProfile | null;
  onToggleLang: () => void;
  onLogout: () => void;
}

const ITEMS: Array<{ id: PageId; icon: typeof AudioWaveform }> = [
  { id: "studio", icon: AudioWaveform },
  { id: "dialogue", icon: MessagesSquare },
  { id: "voices", icon: Mic2 },
  { id: "dictionary", icon: BookOpen },
  { id: "history", icon: History },
  { id: "integrations", icon: PlugZap },
];

export function Sidebar({ active, onChange, lang, user, onToggleLang, onLogout }: SidebarProps) {
  const t = STRINGS[lang];

  return (
    <>
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-white/8 bg-[#0c0f16]/90 backdrop-blur-xl px-4 py-5">
        <div className="flex items-center gap-3 px-2 mb-7">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-violet-500 to-teal-400 flex items-center justify-center shadow-lg shadow-violet-500/20">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">{t.brand}</div>
            <div className="text-xs text-zinc-400">{t.subtitle}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {ITEMS.map(({ id, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                onClick={() => onChange(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? "bg-white/10 text-white shadow-inner border border-white/10"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5 border border-transparent"
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? "text-violet-400" : ""}`} />
                <span>{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-white/8 space-y-2.5">
          {user && (
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-white/4">
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="h-8 w-8 rounded-full object-cover border border-white/10"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="h-8 w-8 rounded-full bg-violet-500/25 text-violet-200 flex items-center justify-center text-xs font-bold">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                {user.email && (
                  <div className="text-[10px] text-zinc-400 truncate">{user.email}</div>
                )}
              </div>
            </div>
          )}

          <button
            onClick={onToggleLang}
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 bg-white/5 hover:bg-white/10 transition cursor-pointer"
          >
            <span>Til / Language</span>
            <span className="font-mono text-violet-300">{lang.toUpperCase()}</span>
          </button>
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-400 hover:text-red-300 hover:bg-red-500/10 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.nav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0b0e15]/95 backdrop-blur-xl px-1.5 py-1.5 flex items-center justify-around">
        {ITEMS.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-[10px] font-medium transition ${
                isActive ? "text-violet-300 bg-violet-500/10" : "text-zinc-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.nav[id].split(" ")[0]}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
