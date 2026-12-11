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
      <header><h1>Open an account</h1><p>You get a 10-digit naira account number and crypto wallets straight away.</p></header>
      <form onSubmit={submit} className="stack">
        <label className="field"><span>Full name</span><input autoComplete="name" value={f.full_name} onChange={set("full_name")} placeholder="First and last name" required /></label>
        <label className="field"><span>Email</span><input type="email" autoComplete="email" value={f.email} onChange={set("email")} required /></label>
        <label className="field"><span>Phone <em>(optional)</em></span><input type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} placeholder="080…" /></label>
        <label className="field"><span>Password</span><input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={set("password")} required /><small>At least 8 characters, not too close to your email.</small></label>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn primary lg block" disabled={busy}>{busy ? "Opening account…" : "Open account"}</button>
      </form>
      <p className="muted small">Already have an account? <Link to="/" className="link">Sign in</Link></p>
    </AuthShell>
  );
}
