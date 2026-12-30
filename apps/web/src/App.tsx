import { useEffect, useState } from "react";
import { api } from "./api";
import { Sidebar, type PageId } from "./components/Sidebar";
import type { Lang } from "./i18n";
import { DictionaryPage } from "./pages/DictionaryPage";
import { DialoguePage } from "./pages/DialoguePage";
import { HistoryPage } from "./pages/HistoryPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { LoginPage } from "./pages/LoginPage";
import { MemesPage } from "./pages/MemesPage";
import { StudioPage } from "./pages/StudioPage";
import { VoicesPage } from "./pages/VoicesPage";
import type { GenerationItem, ProvidersResponse, UserProfile, VoiceInfo } from "./types";

function StudioWelcomeOverlay({
  label,
  sublabel,
  fading,
}: {
  label: string;
  sublabel?: string;
  fading?: boolean;
}) {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0B0C] px-6 transition-opacity duration-500 ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="relative flex items-center justify-center h-24 w-24 mb-7">
        <span className="absolute inset-0 rounded-full border border-[#E85D2F]/40 animate-ring-pulse" />
        <span
          className="absolute inset-0 rounded-full border border-white/15 animate-ring-pulse"
          style={{ animationDelay: "0.75s" }}
        />
        <div className="relative h-16 w-16 rounded-2xl border border-white/15 bg-[#121215] shadow-2xl flex items-center justify-center">
          <img src="/ovozlab-logo.png" alt="OvozLab" className="h-10 w-10 rounded-xl object-cover" />
        </div>
      </div>

      <div className="text-[18px] font-semibold tracking-[-0.02em] text-white animate-fade-up">
        {label}
      </div>
      {sublabel && (
        <div
          className="mt-1.5 text-[12px] font-mono text-zinc-400 animate-fade-up"
          style={{ animationDelay: "80ms" }}
        >
          {sublabel}
        </div>
      )}

      <div className="mt-6 flex items-center gap-1 h-6">
        {[0.5, 0.85, 1, 0.7, 0.95, 0.6, 0.45].map((scale, i) => (
          <span
            key={i}
            className={`w-1 rounded-full animate-bar-dance ${
              i === 2 || i === 4 ? "bg-[#E85D2F]" : "bg-zinc-400"
            }`}
            style={{
              height: `${Math.round(scale * 22)}px`,
              animationDelay: `${i * 0.1}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function App() {
  const [authState, setAuthState] = useState<"loading" | "in" | "out">("loading");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [page, setPage] = useState<PageId>("studio");
  const [lang, setLang] = useState<Lang>("uz");
  const [welcome, setWelcome] = useState<{ show: boolean; fading: boolean; label: string; sub?: string }>({
    show: false,
    fading: false,
    label: "OvozLab studiyasi ochilmoqda",
  });

  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [meta, setMeta] = useState<ProvidersResponse | null>(null);
  const [latestAudio, setLatestAudio] = useState<GenerationItem | null>(null);
  const [requestedVoiceId, setRequestedVoiceId] = useState<string | null>(null);
  const [requestedSnippet, setRequestedSnippet] = useState<string | null>(null);

  const playWelcome = (label: string, sub?: string, holdMs = 850) => {
    setWelcome({ show: true, fading: false, label, sub });
    window.setTimeout(() => {
      setWelcome((prev) => ({ ...prev, fading: true }));
      window.setTimeout(() => {
        setWelcome((prev) => ({ ...prev, show: false, fading: false }));
      }, 480);
    }, holdMs);
  };

  const loadBootstrap = async () => {
    const [meRes, vRes, pRes] = await Promise.all([api.me(), api.voices(), api.providers()]);
    setUser(meRes.user);
    setVoices(vRes.voices);
    setMeta(pRes);
    // Fonda Gapiring worker + m1/f1 ovoz holatini qizdirib qo'yamiz (1-bosish ham tez chiqadi!)
    api.warmup().catch(() => undefined);
    return meRes.user;
  };

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setAuthState("in");
        playWelcome(`Xush kelibsiz, ${res.user.name.split(" ")[0]}`, "Gapiring v2 va Navoiy TTS tayyorlanmoqda", 850);
        api.warmup().catch(() => undefined);
        return Promise.all([api.voices(), api.providers()]).then(([vRes, pRes]) => {
          setVoices(vRes.voices);
          setMeta(pRes);
        });
      })
      .catch(() => setAuthState("out"));
  }, []);

  if (authState === "loading") {
    return (
      <StudioWelcomeOverlay
        label="OvozLab"
        sublabel="Studiya ulanmoqda..."
      />
    );
  }

  if (authState === "out") {
    return (
      <LoginPage
        onSuccess={() => {
          setAuthState("in");
          playWelcome("Xush kelibsiz!", "OvozLab studiyasi ochilmoqda...", 950);
          loadBootstrap()
            .then((u) => {
              if (u?.name) {
                setWelcome((prev) => ({ ...prev, label: `Xush kelibsiz, ${u.name.split(" ")[0]}` }));
              }
            })
            .catch(() => undefined);
        }}
      />
    );
  }

  const gpuReady = Boolean(
    meta?.providers.some((p) => (p.id === "gapiring" || p.id === "hf_space") && p.configured)
  );

  return (
    <div className="min-h-screen flex bg-[#0B0B0C] text-[#F4F4F5] overflow-x-clip">
      {welcome.show && (
        <StudioWelcomeOverlay
          label={welcome.label}
          sublabel={welcome.sub}
          fading={welcome.fading}
        />
      )}

      <Sidebar
        active={page}
        onChange={setPage}
        lang={lang}
        user={user}
        gpuReady={gpuReady}
        onToggleLang={() => setLang((l) => (l === "uz" ? "en" : "uz"))}
        onLogout={async () => {
          await api.logout();
          setUser(null);
          setAuthState("out");
        }}
      />

      <main className="flex-1 min-w-0 flex flex-col pt-12 pb-[70px] lg:pt-0 lg:pb-0">
        {page === "studio" && (
          <div key="studio" className="animate-page-enter flex-1 flex flex-col">
            <StudioPage
              voices={voices}
              providers={meta?.providers ?? []}
              audioTags={meta?.audioTags ?? []}
              latestAudio={latestAudio}
              requestedVoiceId={requestedVoiceId}
              onRequestedVoiceConsumed={() => setRequestedVoiceId(null)}
              requestedSnippet={requestedSnippet}
              onRequestedSnippetConsumed={() => setRequestedSnippet(null)}
              onOpenMemes={() => setPage("memes")}
              onGenerated={(item) => setLatestAudio(item)}
            />
          </div>
        )}
        {page !== "studio" && (
          <div
            key={page}
            className="animate-page-enter flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-9"
          >
            {page === "dialogue" && (
              <DialoguePage voices={voices} onGenerated={(item) => setLatestAudio(item)} />
            )}
            {page === "voices" && (
              <VoicesPage
                voices={voices}
                onRefresh={() => loadBootstrap().catch(() => undefined)}
                onUseVoice={(voice) => {
                  setRequestedVoiceId(voice.id);
                  setPage("studio");
                }}
              />
            )}
            {page === "memes" && (
              <MemesPage
                onInsertTag={(tag) => {
                  setRequestedSnippet(tag);
                  setPage("studio");
                }}
              />
            )}
            {page === "dictionary" && <DictionaryPage />}
            {page === "history" && <HistoryPage />}
            {page === "integrations" && <IntegrationsPage meta={meta} />}
          </div>
        )}
      </main>
    </div>
  );
}
export default App;
