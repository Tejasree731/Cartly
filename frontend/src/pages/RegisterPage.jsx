import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Store, ArrowRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Button, Input } from "../components/ui";

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register(name, email, password);
      toast.success("Account created! Welcome to Cartly.");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "Could not create account");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#F6F7F9]">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-sm p-7 sm:p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="h-9 w-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 leading-none">Cartly</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Cashier registration</div>
          </div>
        </div>

        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Create your account</h1>
        <p className="text-sm text-slate-500 mt-1">
          New accounts start with the <span className="font-medium text-slate-700">CASHIER</span> role.
          An admin can upgrade permissions later.
        </p>

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3.5 py-2.5 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <Input
            id="name"
            label="Full name"
            placeholder="Priya Nair"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            autoFocus
          />
          <Input
            id="email"
            label="Email address"
            type="email"
            placeholder="priya@store.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            id="password"
            label="Password"
            type="password"
            placeholder="At least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />

          <Button type="submit" loading={submitting} size="lg" className="w-full">
            Create account
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-emerald-600 hover:text-emerald-700">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

