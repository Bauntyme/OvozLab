import { useEffect, useState } from "react";
import { api } from "./api";
import { Sidebar, type PageId } from "./components/Sidebar";
import type { Lang } from "./i18n";
import { DictionaryPage } from "./pages/DictionaryPage";
import { DialoguePage } from "./pages/DialoguePage";
import { HistoryPage } from "./pages/HistoryPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { LoginPage } from "./pages/LoginPage";
import { StudioPage } from "./pages/StudioPage";
import { VoicesPage } from "./pages/VoicesPage";
import type { GenerationItem, ProvidersResponse, UserProfile, VoiceInfo } from "./types";

export function App() {
  const [authState, setAuthState] = useState<"loading" | "in" | "out">("loading");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [page, setPage] = useState<PageId>("studio");
  const [lang, setLang] = useState<Lang>("uz");

  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [meta, setMeta] = useState<ProvidersResponse | null>(null);
  const [latestAudio, setLatestAudio] = useState<GenerationItem | null>(null);
  const [requestedVoiceId, setRequestedVoiceId] = useState<string | null>(null);

  const loadBootstrap = async () => {
    const [meRes, vRes, pRes] = await Promise.all([api.me(), api.voices(), api.providers()]);
    setUser(meRes.user);
    setVoices(vRes.voices);
    setMeta(pRes);
  };

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setAuthState("in");
        return Promise.all([api.voices(), api.providers()]).then(([vRes, pRes]) => {
          setVoices(vRes.voices);
          setMeta(pRes);
        });
      })
      .catch(() => setAuthState("out"));
  }, []);

  if (authState === "loading") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#0B0B0C] text-xs font-mono uppercase tracking-[0.14em] text-zinc-500">
        <img src="/ovozlab-logo.png" alt="OvozLab" className="h-8 w-8 rounded-lg opacity-80" />
        <span>Yuklanmoqda</span>
      </div>
    );
  }

  if (authState === "out") {
    return (
      <LoginPage
        onSuccess={() => {
          setAuthState("in");
          loadBootstrap().catch(() => undefined);
        }}
      />
    );
  }

  const gpuReady = Boolean(
    meta?.providers.some((p) => (p.id === "gapiring" || p.id === "hf_space") && p.configured)
  );

  return (
    <div className="min-h-screen flex bg-[#0B0B0C] text-[#F4F4F5]">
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

      <main className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {page === "studio" && (
          <StudioPage
            voices={voices}
            providers={meta?.providers ?? []}
            audioTags={meta?.audioTags ?? []}
            latestAudio={latestAudio}
            requestedVoiceId={requestedVoiceId}
            onRequestedVoiceConsumed={() => setRequestedVoiceId(null)}
            onGenerated={(item) => setLatestAudio(item)}
          />
        )}
        {page !== "studio" && (
          <div className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-7 sm:py-9">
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
