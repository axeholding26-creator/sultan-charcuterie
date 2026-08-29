import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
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
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (getStoredUser()) navigate({ to: "/" });
  }, [navigate]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: y * 14, y: -x * 14 });
  };
  const handleMouseLeave = () => setTilt({ x: 0, y: 0 });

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
    <div
      className="min-h-screen flex items-center justify-center px-4 overflow-hidden relative"
      style={{
        background: "linear-gradient(135deg, #7B0D0D 0%, #4A0000 25%, #2D0000 50%, #4A0000 75%, #7B0D0D 100%)",
        backgroundSize: "400% 400%",
        animation: "sultan-bg 12s ease infinite",
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* Floating orbs */}
      {[
        { w: 320, h: 320, top: "-10%", left: "-8%", delay: "0s", dur: "7s", color: "rgba(201,162,39,0.18)" },
        { w: 200, h: 200, top: "60%", left: "-5%", delay: "1.5s", dur: "9s", color: "rgba(139,0,0,0.35)" },
        { w: 260, h: 260, top: "5%", right: "-6%", left: "unset", delay: "0.8s", dur: "8s", color: "rgba(201,162,39,0.12)" },
        { w: 180, h: 180, top: "70%", right: "5%", left: "unset", delay: "2s", dur: "6s", color: "rgba(255,200,80,0.10)" },
        { w: 140, h: 140, top: "40%", left: "50%", delay: "1s", dur: "11s", color: "rgba(201,162,39,0.08)" },
        { w: 100, h: 100, top: "15%", left: "30%", delay: "3s", dur: "8s", color: "rgba(255,180,60,0.10)" },
      ].map((orb, i) => (
        <div
          key={i}
          className="absolute rounded-full pointer-events-none"
          style={{
            width: orb.w,
            height: orb.h,
            top: orb.top,
            left: (orb as any).left !== "unset" ? (orb as any).left : "unset",
            right: (orb as any).right,
            background: `radial-gradient(circle, ${orb.color} 0%, transparent 70%)`,
            filter: "blur(40px)",
            animation: `sultan-float ${orb.dur} ease-in-out ${orb.delay} infinite`,
          }}
        />
      ))}

      <div className="w-full max-w-sm relative z-10">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8" style={{ animation: "sultan-slide-up 0.7s cubic-bezier(0.16,1,0.3,1) both" }}>
          <img
            src="/logosultan.png"
            alt="Sultan Charcuterie"
            className="h-40 object-contain mb-4"
            style={{ animation: "sultan-float 4s ease-in-out infinite, sultan-glow 3s ease-in-out infinite" }}
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
          <h1
            className="text-3xl font-extrabold tracking-tight text-white drop-shadow"
            style={{ animation: "sultan-slide-up 0.7s cubic-bezier(0.16,1,0.3,1) 0.1s both" }}
          >
            Sultan Charcuterie
          </h1>
          <p
            className="text-base font-medium text-red-200 mt-1"
            style={{ animation: "sultan-slide-up 0.7s cubic-bezier(0.16,1,0.3,1) 0.2s both" }}
          >
            Plateforme de gestion — Cameroun
          </p>
        </div>

        {/* 3D card */}
        <div
          ref={cardRef}
          style={{
            transform: `perspective(1000px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
            transformStyle: "preserve-3d",
            transition: tilt.x === 0 && tilt.y === 0 ? "transform 0.6s cubic-bezier(0.16,1,0.3,1)" : "transform 0.08s linear",
            animation: "sultan-card-enter 0.8s cubic-bezier(0.16,1,0.3,1) 0.1s both",
          }}
        >
          <div
            className="rounded-2xl p-7 shadow-2xl"
            style={{
              background: "rgba(255,255,255,0.07)",
              backdropFilter: "blur(24px)",
              border: "1px solid rgba(255,255,255,0.15)",
              boxShadow: "0 25px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.12)",
            }}
          >
            <h2
              className="text-xl font-extrabold text-white mb-6"
              style={{ animation: "sultan-slide-up 0.6s ease-out 0.35s both" }}
            >
              Connexion
            </h2>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2" style={{ animation: "sultan-slide-up 0.6s ease-out 0.42s both" }}>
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
                  className="w-full rounded-lg px-4 py-3 text-base font-semibold text-white placeholder:text-red-300/60 focus:outline-none focus:ring-2 focus:ring-amber-400/60 transition-all"
                  style={{
                    background: "rgba(255,255,255,0.10)",
                    border: "1px solid rgba(255,255,255,0.22)",
                  }}
                />
              </div>

              <div className="space-y-2" style={{ animation: "sultan-slide-up 0.6s ease-out 0.50s both" }}>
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
                    className="w-full rounded-lg px-4 py-3 pr-12 text-base font-semibold text-white placeholder:text-red-300/60 focus:outline-none focus:ring-2 focus:ring-amber-400/60 transition-all"
                    style={{
                      background: "rgba(255,255,255,0.10)",
                      border: "1px solid rgba(255,255,255,0.22)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-red-200 hover:text-white transition-colors"
                  >
                    {showPwd ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  className="rounded-lg px-4 py-3 text-sm font-semibold text-white"
                  style={{
                    background: "rgba(220,38,38,0.25)",
                    border: "1px solid rgba(220,38,38,0.40)",
                    animation: "sultan-bounce-in 0.3s ease-out both",
                  }}
                >
                  {error}
                </div>
              )}

              <div style={{ animation: "sultan-slide-up 0.6s ease-out 0.58s both" }}>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-lg px-4 py-3.5 text-base font-extrabold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                  style={{
                    background: "linear-gradient(135deg, #FFD700 0%, #C9A227 50%, #FFB800 100%)",
                    color: "#3D1A00",
                    boxShadow: "0 4px 24px rgba(201,162,39,0.45), 0 1px 0 rgba(255,255,255,0.3) inset",
                    animation: "sultan-ring 2.5s ease-in-out infinite",
                  }}
                >
                  {loading && <Loader2 className="h-5 w-5 animate-spin" />}
                  {loading ? "Connexion en cours…" : "Se connecter"}
                </button>
              </div>
            </form>
          </div>
        </div>

        <p
          className="text-center text-xs font-medium text-red-300/60 mt-5"
          style={{ animation: "sultan-slide-up 0.6s ease-out 0.7s both" }}
        >
          BY AXE DIGITAL
        </p>
      </div>
    </div>
  );
}
