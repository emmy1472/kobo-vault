import { FormEvent, ReactNode, useState } from "react";
import { Link } from "react-router";
import Icon, { Logo } from "../components/Icon";
import InstallPrompt from "../components/InstallPrompt";
import { Avatar, ErrorNote } from "../components/ui";
import { login } from "../lib/api";

const DEMO_PASSWORD = "KoboDemo2026!";
const DEMOS = [
  { email: "ada@demo.kobovault.app", name: "Adaeze Okafor", role: "Tier 2 · can trade crypto" },
  { email: "tunde@demo.kobovault.app", name: "Tunde Bakare", role: "Tier 1 · lower limits" },
  { email: "ops@demo.kobovault.app", name: "Kemi Adeyemi", role: "Staff · back office" },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-side">
        <div className="brand"><Logo inverse />Kobo Vault</div>
        <div>
          <h2>A naira account with the books open.</h2>
          <p>Transfers, card top-ups and crypto at a locked price, on a double-entry ledger that re-checks its own balances.</p>
        </div>
        <div className="foot">
          <span>Portfolio project · no real money</span>
          <a href="https://github.com/emmy1472/kobo-vault" target="_blank" rel="noreferrer">Source on GitHub</a>
        </div>
      </section>
      <main className="auth-main">
        <div className="auth-form">
          <div className="brand auth-brand" style={{ padding: 0 }}><Logo />Kobo Vault</div>
          {children}
        </div>
      </main>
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
      <header><h1>Sign in</h1><p>Use a demo customer, or your own account.</p></header>

      <section className="stack tight">
        <span className="label">Demo customers · PIN 1234</span>
        <div className="demo-list">
          {DEMOS.map((d) => (
            <button key={d.email} type="button" className="list-row" onClick={() => go(d.email, DEMO_PASSWORD, d.email)} disabled={!!busy}>
              <Avatar name={d.name} size={34} />
              <span className="grow"><span className="title" style={{ display: "block" }}>{d.name}</span><span className="sub" style={{ display: "block" }}>{d.role}</span></span>
              {busy === d.email ? <span className="spinner" /> : <Icon name="next" size={16} />}
            </button>
          ))}
        </div>
      </section>

      <div className="divider">or</div>
      <form onSubmit={submit} className="stack">
        <label className="field"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn primary lg block" disabled={!!busy}>{busy === "form" ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="muted small">New to Kobo Vault? <Link to="/register" className="link">Open an account</Link></p>
      <InstallPrompt variant="button" />
    </AuthShell>
  );
}
