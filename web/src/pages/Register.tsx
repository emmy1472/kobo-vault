import { FormEvent, useState } from "react";
import { Link } from "react-router";
import { ErrorNote } from "../components/ui";
import { register } from "../lib/api";
import { AuthShell } from "./Login";

export default function Register() {
  const [f, setF] = useState({ full_name: "", email: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await register(f); } catch (err: any) { setError(err.message); setBusy(false); }
  };

  return (
    <AuthShell>
      <div className="auth-card">
        <h1>Open an account</h1>
        <p className="muted">You'll get a 10-digit naira account number and crypto wallets straight away.</p>
        <form onSubmit={submit} className="stack">
          <label className="field"><span>Full name</span><input autoComplete="name" value={f.full_name} onChange={set("full_name")} placeholder="First and last name" required /></label>
          <label className="field"><span>Email</span><input type="email" autoComplete="email" value={f.email} onChange={set("email")} required /></label>
          <label className="field"><span>Phone <em>(optional)</em></span><input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} placeholder="080…" /></label>
          <label className="field"><span>Password</span><input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={set("password")} required /></label>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary block" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        </form>
        <p className="muted center small">Already banking with us? <Link to="/">Sign in</Link></p>
      </div>
    </AuthShell>
  );
}
