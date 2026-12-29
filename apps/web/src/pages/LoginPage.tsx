import { useEffect, useState } from "react";
import { ChevronDown, Lock, Sparkles } from "lucide-react";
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

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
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
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kirishda xato");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#10141d]/90 backdrop-blur-xl p-8 shadow-2xl shadow-black/50 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-violet-500 to-teal-400 flex items-center justify-center shadow-lg shadow-violet-500/25">
            <Sparkles className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">OvozLab</h1>
            <p className="text-xs text-zinc-400">O‘zbekcha Neural TTS Studio + ChatGPT MCP</p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-zinc-400">
          Har kim o‘z Google akkaunti bilan kirib, qiz bola va o‘g‘il bola ovozlarida tiniq o‘zbekcha audio yaratishi hamda ChatGPT MCP ga ulashi mumkin.
        </p>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {googleEnabled && (
          <a
            href="/api/auth/google"
            className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 text-sm font-semibold shadow-lg transition"
          >
            <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" aria-hidden="true">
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
            Google bilan kirish
          </a>
        )}

        {passwordEnabled && (
          <div className="pt-1">
            {googleEnabled && (
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 py-1 cursor-pointer"
              >
                <span>Admin parol bilan kirish</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showPassword ? "rotate-180" : ""}`}
                />
              </button>
            )}

            {showPassword && (
              <form onSubmit={submit} className="space-y-3 mt-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Admin parol
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Parolni kiriting"
                      className="w-full rounded-xl border border-white/10 bg-[#0a0d14] pl-10 pr-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/70"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-teal-500 hover:from-violet-500 hover:to-teal-400 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 disabled:opacity-60 transition cursor-pointer"
                >
                  {loading ? "Tekshirilmoqda..." : "Kirish"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
