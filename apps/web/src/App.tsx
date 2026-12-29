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
      <div className="min-h-screen flex items-center justify-center text-sm text-zinc-400">
        Yuklanmoqda...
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

  return (
    <div className="min-h-screen flex bg-transparent text-zinc-100">
      <Sidebar
        active={page}
        onChange={setPage}
        lang={lang}
        user={user}
        onToggleLang={() => setLang((l) => (l === "uz" ? "en" : "uz"))}
        onLogout={async () => {
          await api.logout();
          setUser(null);
          setAuthState("out");
        }}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8 max-w-7xl mx-auto w-full">
        {page === "studio" && (
          <StudioPage
            voices={voices}
            providers={meta?.providers ?? []}
            audioTags={meta?.audioTags ?? []}
            latestAudio={latestAudio}
            onGenerated={(item) => setLatestAudio(item)}
          />
        )}
        {page === "dialogue" && (
          <DialoguePage voices={voices} onGenerated={(item) => setLatestAudio(item)} />
        )}
        {page === "voices" && (
          <VoicesPage voices={voices} onRefresh={() => loadBootstrap().catch(() => undefined)} />
        )}
        {page === "dictionary" && <DictionaryPage />}
        {page === "history" && <HistoryPage />}
        {page === "integrations" && <IntegrationsPage meta={meta} />}
      </main>
    </div>
  );
}
export default App;
