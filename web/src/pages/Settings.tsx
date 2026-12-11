import { FormEvent, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import { Avatar, CopyButton, ErrorNote, PageHead, useToast } from "../components/ui";
import { api, logout, session, User } from "../lib/api";
import { groupNumber, longDate } from "../lib/format";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function Settings({ user }: { user: User }) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => fn(e.target.value.replace(/\D/g, "").slice(0, 4));

  const run = (fn: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await fn(); setPassword(""); setPin(""); setCurrent(""); } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  const setFirst = run(async () => { session.setUser(await api<User>("pin/", { body: { password, pin } })); toast("Transaction PIN set"); });
  const change = run(async () => { await api("pin/change/", { body: { current_pin: current, new_pin: pin } }); toast("PIN changed"); });

  return (
    <div className="page narrow">
      <PageHead title="Settings" />
      <section className="card profile">
        <Avatar name={user.full_name} size={56} />
        <div className="grow"><b>{user.full_name}</b><span className="muted">{user.email}</span><span className="muted small">Member since {longDate(user.date_joined).split(",")[0]}</span></div>
      </section>
      {user.account_number && (
        <section className="card row between">
          <div><span className="muted small">Account number</span><div className="mono big">{groupNumber(user.account_number)}</div></div>
          <CopyButton text={user.account_number} />
        </section>
      )}

      <section className="card stack">
        <header className="card-head"><h2>Transaction PIN</h2>{user.has_pin && <span className="badge pos"><Icon name="check" size={12} />Set</span>}</header>
        <p className="muted small">Your 4-digit PIN approves transfers, withdrawals and trades. Five wrong tries lock it for 15 minutes.</p>
        {!user.has_pin ? (
          <form className="stack" onSubmit={setFirst}>
            <label className="field"><span>Account password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <label className="field"><span>New PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={digits(setPin)} placeholder="4 digits" /></label>
            <ErrorNote>{error}</ErrorNote>
            <button className="btn primary" disabled={busy || !password || pin.length !== 4}>Set PIN</button>
          </form>
        ) : (
          <form className="stack" onSubmit={change}>
            <label className="field"><span>Current PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={current} onChange={digits(setCurrent)} /></label>
            <label className="field"><span>New PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={digits(setPin)} /></label>
            <ErrorNote>{error}</ErrorNote>
            <button className="btn" disabled={busy || current.length !== 4 || pin.length !== 4}>Change PIN</button>
          </form>
        )}
        {user.is_demo && <p className="muted small">Demo accounts use PIN 1234.</p>}
      </section>

      <section className="card links">
        <Link to="/kyc"><Icon name="shield" />Verification &amp; limits<span className="muted">Tier {user.kyc_tier}</span></Link>
        <a href={`${API}/api/docs/`} target="_blank" rel="noreferrer"><Icon name="book" />API documentation</a>
        <a href="https://github.com/emmy1472/kobo-vault" target="_blank" rel="noreferrer"><Icon name="github" />Source code</a>
        <button onClick={logout}><Icon name="logout" />Log out</button>
      </section>
    </div>
  );
}
