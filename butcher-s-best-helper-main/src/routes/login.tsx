import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { auth, setAuth, getStoredUser } from "@/lib/api";
import { Eye, EyeOff, Loader2 } from "lucide-react";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (getStoredUser()) navigate({ to: "/" });
  }, [navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { access_token, user } = await auth.login(email, password);
      setAuth(access_token, user);
      navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email ou mot de passe incorrect.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: "linear-gradient(135deg, #7B0D0D 0%, #4A0000 100%)" }}>
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <img
            src="/logosultan.png"
            alt="Sultan Charcuterie"
            className="h-40 object-contain mb-4 drop-shadow-lg"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
          <h1 className="text-3xl font-extrabold tracking-tight text-white drop-shadow">Sultan Charcuterie</h1>
          <p className="text-base font-medium text-red-200 mt-1">Plateforme de gestion — Cameroun</p>
        </div>

        {/* Carte connexion */}
        <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/20 p-7 shadow-2xl">
          <h2 className="text-xl font-extrabold text-white mb-6">Connexion</h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-bold text-red-100" htmlFor="email">
                Adresse email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@delba.local"
                className="w-full rounded-lg border border-white/30 bg-white/15 px-4 py-3 text-base font-semibold text-white placeholder:text-red-300/70 focus:outline-none focus:ring-2 focus:ring-white/50"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-red-100" htmlFor="password">
                Mot de passe
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPwd ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-white/30 bg-white/15 px-4 py-3 pr-12 text-base font-semibold text-white placeholder:text-red-300/70 focus:outline-none focus:ring-2 focus:ring-white/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-red-200 hover:text-white"
                >
                  {showPwd ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-white/20 border border-white/30 px-4 py-3 text-sm font-semibold text-white">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-3.5 text-base font-extrabold text-red-900 transition-all hover:bg-red-100 disabled:opacity-60 disabled:cursor-not-allowed shadow-lg"
            >
              {loading && <Loader2 className="h-5 w-5 animate-spin" />}
              {loading ? "Connexion en cours…" : "Se connecter"}
            </button>
          </form>
        </div>

        <p className="text-center text-xs font-medium text-red-300/70 mt-5">
          BY AXE DIGITAL
        </p>
      </div>
    </div>
  );
}
