import { FormEvent, ReactNode, useState } from "react";
import { Link } from "react-router";
import Icon, { Logo } from "../components/Icon";
import { ErrorNote } from "../components/ui";
import { login } from "../lib/api";

const DEMO_PASSWORD = "KoboDemo2026!";
const DEMOS = [
  { email: "ada@demo.kobovault.app", name: "Adaeze", role: "Tier 2 · trades crypto" },
  { email: "tunde@demo.kobovault.app", name: "Tunde", role: "Tier 1 · limits apply" },
  { email: "ops@demo.kobovault.app", name: "Kemi", role: "Staff · back office" },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-art">
        <div className="brand big"><Logo size={56} /><div><b>Kobo Vault</b><span>Naira accounts &amp; crypto wallets</span></div></div>
        <div className="auth-pitch">
          <h2>Every kobo accounted for.</h2>
          <p>Send naira, fund with a card, and trade crypto at a locked price, all on a double-entry ledger that proves its own balances.</p>
          <ul>
            <li><Icon name="check" size={16} />Double-entry ledger with an integrity check</li>
            <li><Icon name="check" size={16} />Transaction PIN with lockout, idempotent transfers</li>
            <li><Icon name="check" size={16} />Paystack test-mode card deposits</li>
            <li><Icon name="check" size={16} />KYC tiers with CBN-style limits</li>
          </ul>
        </div>
        <p className="auth-foot">Portfolio project by Emmanuel Akinmolayan · no real money</p>
      </section>
      <section className="auth-panel">{children}</section>
    </div>
  );
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (e: string, p: string, who: string) => {
    setBusy(who); setError(null);
    try { await login(e, p); } catch (err: any) { setError(err.status === 401 ? "Email or password is incorrect." : err.message); setBusy(null); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); go(email, password, "form"); };

  return (
    <AuthShell>
      <div className="auth-card">
        <h1>Welcome back</h1>
        <p className="muted">Sign in to your Kobo Vault.</p>

        <div className="demo-logins">
          <span className="label">Try a demo account (PIN 1234)</span>
          {DEMOS.map((d) => (
            <button key={d.email} className="demo-login" onClick={() => go(d.email, DEMO_PASSWORD, d.email)} disabled={!!busy}>
              <b>{d.name}</b><span>{d.role}</span>
              {busy === d.email ? <span className="spinner sm" /> : <Icon name="next" size={16} />}
            </button>
          ))}
        </div>

        <div className="divider"><span>or with email</span></div>
        <form onSubmit={submit} className="stack">
          <label className="field"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="field"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary block" disabled={!!busy}>{busy === "form" ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="muted center small">New here? <Link to="/register">Open an account</Link></p>
      </div>
    </AuthShell>
  );
}
