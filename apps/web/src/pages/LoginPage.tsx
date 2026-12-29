import { useEffect, useState } from "react";
import { ChevronDown, Lock } from "lucide-react";
import { api } from "../api";

interface LoginPageProps {
  onSuccess: () => void;
}

const AUTH_ERRORS: Record<string, string> = {
  google_disabled: "Google bilan kirish hali sozlanmagan (Render Env'ga GOOGLE_CLIENT_ID va GOOGLE_CLIENT_SECRET qo‘shing).",
  invalid_state: "Xavfsizlik tekshiruvi tugadi. Qaytadan urinib ko‘ring.",
  email_unverified: "Google email tasdiqlanmagan.",
  email_not_allowed: "Bu email akkauntga ruxsat berilmagan.",
  token_exchange_failed: "Google token olishda xato (Redirect URI ni tekshiring).",
  google_error: "Google bilan kirishda xato yuz berdi.",
};

const BARS = [28, 46, 72, 38, 86, 54, 96, 62, 40, 78, 52, 88, 34, 68, 92, 44, 70, 50, 32, 60];

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("authError");
    if (code) {
      setError(AUTH_ERRORS[code] || "Kirishda xato yuz berdi.");
      window.history.replaceState({}, "", window.location.pathname);
    }

    api
      .authProviders()
      .then((p) => {
        setGoogleEnabled(p.googleEnabled);
        setPasswordEnabled(p.passwordEnabled);
        if (!p.googleEnabled && p.passwordEnabled) {
          setShowPassword(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.login(password);
      setEntering(true);
      window.setTimeout(() => onSuccess(), 320);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kirishda xato");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0B0C] grid grid-cols-1 lg:grid-cols-12 overflow-x-clip">
      {entering && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0B0C]/95 backdrop-blur-sm">
          <div className="relative flex items-center justify-center h-20 w-20 mb-5">
            <span className="absolute inset-0 rounded-full border border-[#E85D2F]/45 animate-ring-pulse" />
            <img src="/ovozlab-logo.png" alt="OvozLab" className="relative h-12 w-12 rounded-xl object-cover border border-white/15" />
          </div>
          <div className="text-[14px] font-medium text-white animate-fade-up">Studiyaga kirilmoqda...</div>
        </div>
      )}

      {/* Left: Editorial Studio Identity */}
      <div className="hidden lg:flex lg:col-span-7 flex-col justify-between p-12 border-r border-white/[0.06] bg-[#0E0E10]">
        <div className="flex items-center gap-2.5 animate-fade-up">
          <img
            src="/ovozlab-logo.png"
            alt="OvozLab"
            className="h-8 w-8 rounded-lg object-cover border border-white/10"
          />
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">OvozLab</span>
          <span className="ml-2 text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500 border border-white/[0.08] px-1.5 py-0.5 rounded">
            Studio
          </span>
        </div>

        <div className="max-w-lg space-y-8">
          <div className="space-y-4 animate-fade-up" style={{ animationDelay: "90ms" }}>
            <h1 className="text-[40px] leading-[1.08] font-semibold tracking-[-0.035em] text-white">
              O‘zbek tilida tiniq, jonli ovoz studiyasi.
            </h1>
            <p className="text-[15px] leading-relaxed text-zinc-400">
              Lotin va kirill matn, sonlar, sanalar va murakkab gaplarni studiya sifatida o‘qish.
              Gapiring v2 (24/7), Navoiy TTS GPU ovozlari va ChatGPT MCP integratsiyasi bitta joyda.
            </p>
          </div>

          {/* Acoustic Waveform Motif */}
          <div className="flex items-center gap-1.5 h-16 animate-fade-up" style={{ animationDelay: "180ms" }}>
            {BARS.map((h, i) => (
              <div
                key={i}
                className={`w-1.5 rounded-full studio-bar ${
                  i === 6 || i === 14 ? "bg-[#E85D2F]" : "bg-zinc-300"
                }`}
                style={{
                  height: `${h}%`,
                  animationDelay: `${(i * 0.11).toFixed(2)}s`,
                }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
          <span>24 kHz · Gapiring v2 · Navoiy TTS · MCP OAuth 2.1</span>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="hover:text-white transition">Maxfiylik</a>
            <a href="/terms" className="hover:text-white transition">Shartlar</a>
          </div>
        </div>
      </div>

      {/* Right: Sign-In Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6 animate-fade-up" style={{ animationDelay: "120ms" }}>
          <div className="flex lg:hidden items-center gap-2.5 mb-2">
            <img
              src="/ovozlab-logo.png"
              alt="OvozLab"
              className="h-8 w-8 rounded-lg object-cover border border-white/10"
            />
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-white">OvozLab</span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">
              Studiyaga kirish
            </h2>
            <p className="text-[13px] text-zinc-400">
              Shaxsiy audiolaringiz, lug‘atingiz va API kalitlaringiz alohida saqlanadi.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {googleEnabled && (
            <a
              href="/api/auth/google"
              onClick={() => setEntering(true)}
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg bg-[#F4F4F5] hover:bg-white active:scale-[0.99] text-[#09090B] text-[13px] font-medium transition"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Google bilan davom etish
            </a>
          )}

          {passwordEnabled && (
            <div className="pt-2 border-t border-white/[0.06]">
              {googleEnabled && (
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="w-full flex items-center justify-center gap-1.5 text-[12px] text-zinc-500 hover:text-zinc-300 py-1 cursor-pointer transition"
                >
                  <span>Admin parol bilan kirish</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showPassword ? "rotate-180" : ""}`}
                  />
                </button>
              )}

              {showPassword && (
                <form onSubmit={submit} className="space-y-3 mt-3">
                  <div className="relative">
                    <Lock className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Admin parol"
                      className="w-full rounded-lg border border-white/[0.1] bg-[#111113] pl-9 pr-3 py-2.5 text-[13px] text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className={`w-full py-2.5 rounded-lg text-[13px] font-semibold disabled:opacity-50 transition cursor-pointer ${
                      googleEnabled
                        ? "border border-white/[0.12] bg-white/[0.06] hover:bg-white/[0.12] text-white"
                        : "bg-[#F4F4F5] hover:bg-white text-[#09090B]"
                    }`}
                  >
                    {loading ? "Tekshirilmoqda..." : "Kirish"}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="flex lg:hidden items-center justify-center gap-4 pt-4 text-[11px] text-zinc-600">
            <a href="/privacy" className="hover:text-zinc-400">Maxfiylik</a>
            <span>·</span>
            <a href="/terms" className="hover:text-zinc-400">Shartlar</a>
          </div>
        </div>
      </div>
    </div>
  );
}
