import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Store, Sparkles, ShoppingCart, PackageCheck, ArrowRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getGoogleAuthUrl } from "../lib/api";
import { Button, Input } from "../components/ui";

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(oauthError || "");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      toast.success("Welcome back to Cartly!");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(role) {
    if (role === "admin") {
      setEmail("admin@cartly.local");
      setPassword("admin123");
    } else {
      setEmail("cashier@cartly.local");
      setPassword("cashier123");
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[#0F172A] text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-indigo-500/15 blur-3xl pointer-events-none" />

        <div className="relative flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500 flex items-center justify-center shadow-lg">
            <Store className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight leading-none">Cartly</div>
            <div className="text-xs text-slate-400 mt-1">Smart Retail Suite</div>
          </div>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-3xl font-bold tracking-tight leading-tight">
            Inventory, POS billing, and CatBoost demand forecasting in one place.
          </h1>
          <p className="text-slate-400 text-sm mt-4 leading-relaxed">
            Run fast checkout at the counter, keep stock healthy across every supplier,
            and get 14-day AI demand predictions tuned for seasons, festivals, and weather.
          </p>

          <div className="mt-8 space-y-3.5 text-sm">
            <div className="flex items-center gap-3 text-slate-200">
              <span className="h-8 w-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                <ShoppingCart className="h-4 w-4" />
              </span>
              Real-time transactional POS checkout with instant stock deduction
            </div>
            <div className="flex items-center gap-3 text-slate-200">
              <span className="h-8 w-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4" />
              </span>
              CatBoost ML 14-day forecasts with automatic moving-average fallback
            </div>
            <div className="flex items-center gap-3 text-slate-200">
              <span className="h-8 w-8 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                <PackageCheck className="h-4 w-4" />
              </span>
              Role-based access control for Store Admins and Cashiers
            </div>
          </div>
        </div>

        <div className="relative text-xs text-slate-500">
          Cartly Retail OS · PostgreSQL + Express + CatBoost ML
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex items-center justify-center p-6 sm:p-10 bg-[#F6F7F9]">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-sm p-7 sm:p-8">
          <div className="lg:hidden flex items-center gap-2.5 mb-6">
            <div className="h-9 w-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
              <Store className="h-5 w-5" />
            </div>
            <div className="text-base font-bold text-slate-900">Cartly</div>
          </div>

          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Sign in to Cartly</h2>
          <p className="text-sm text-slate-500 mt-1">
            Enter your credentials to access your store dashboard.
          </p>

          {error && (
            <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3.5 py-2.5 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <Input
              id="email"
              label="Email address"
              type="email"
              placeholder="admin@cartly.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
            <Input
              id="password"
              label="Password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <Button type="submit" loading={submitting} size="lg" className="w-full">
              Sign in
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-2.5 text-slate-400">or</span>
            </div>
          </div>

          <a
            href={getGoogleAuthUrl()}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Continue with Google
          </a>

          {/* Quick Demo Fillers */}
          <div className="mt-5 rounded-xl bg-slate-50 border border-slate-200/70 p-3">
            <div className="text-[11px] font-medium text-slate-500 mb-2">
              Seeded demo accounts (click to fill):
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="text-left rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:border-emerald-300 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-800">Admin</div>
                <div className="text-[10px] text-slate-500 truncate">admin@cartly.local</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("cashier")}
                className="text-left rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:border-emerald-300 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-800">Cashier</div>
                <div className="text-[10px] text-slate-500 truncate">cashier@cartly.local</div>
              </button>
            </div>
          </div>

          <p className="mt-5 text-center text-xs text-slate-500">
            New cashier?{" "}
            <Link to="/register" className="font-semibold text-emerald-600 hover:text-emerald-700">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

