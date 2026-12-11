import { FormEvent, ReactNode, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import { Avatar, CopyButton, ErrorNote, PageHead, useToast } from "../components/ui";
import { api, logout, session, User } from "../lib/api";
import { groupNumber, longDate } from "../lib/format";
import { useInstall } from "../lib/pwa";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function Row({ icon, title, text, end, to, href, onClick }: { icon: string; title: string; text?: ReactNode; end?: ReactNode; to?: string; href?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="kind-icon" style={{ width: 36, height: 36 }}><Icon name={icon} size={18} /></span>
      <span className="grow"><span className="title" style={{ display: "block" }}>{title}</span>{text && <span className="sub" style={{ display: "block" }}>{text}</span>}</span>
      {end ?? ((to || href || onClick) && <Icon name="next" size={16} />)}
    </>
  );
  if (to) return <Link to={to} className="list-row">{body}</Link>;
  if (href) return <a href={href} target="_blank" rel="noreferrer" className="list-row">{body}</a>;
  if (onClick) return <button type="button" className="list-row" onClick={onClick}>{body}</button>;
  return <div className="list-row">{body}</div>;
}

export default function Settings({ user }: { user: User }) {
  const toast = useToast();
  const { state: install, install: doInstall } = useInstall();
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
      <PageHead title="Account" />

      <section className="row" style={{ gap: 16 }}>
        <Avatar name={user.full_name} size={52} />
        <div className="grow">
          <b style={{ fontSize: 17 }}>{user.full_name}</b>
          <div className="muted small">{user.email}</div>
          <div className="faint xs">Customer since {longDate(user.date_joined).split(",")[0]}</div>
        </div>
      </section>

      <section className="section">
        <span className="label">Your account</span>
        <div className="list">
          {user.account_number && <Row icon="bank" title="Account number" text={<span className="mono">{groupNumber(user.account_number)}</span>} end={<CopyButton text={user.account_number} />} />}
          <Row icon="shield" title="Verification and limits" text={`Tier ${user.kyc_tier} of 3${user.kyc_tier < 3 ? " · upgrade for higher limits" : " · fully verified"}`} to="/kyc" />
          <Row icon="download" title="Statements" text="Download your activity as CSV" to="/activity" />
        </div>
      </section>

      <section className="section" id="pin">
        <div className="section-head"><span className="label">Transaction PIN</span>{user.has_pin && <span className="badge pos"><Icon name="check" size={12} />Set</span>}</div>
        <p className="muted small" style={{ marginBottom: 12 }}>Your 4-digit PIN approves transfers, withdrawals and trades. Five wrong tries lock it for 15 minutes.{user.is_demo && " Demo accounts use 1234."}</p>
        {!user.has_pin ? (
          <form className="stack" onSubmit={setFirst}>
            <label className="field"><span>Account password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <label className="field"><span>New PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={digits(setPin)} placeholder="4 digits" /></label>
            <ErrorNote>{error}</ErrorNote>
            <button className="btn primary" disabled={busy || !password || pin.length !== 4}>Set PIN</button>
          </form>
        ) : (
          <form className="stack" onSubmit={change}>
            <div className="row" style={{ gap: 12, alignItems: "flex-end" }}>
              <label className="field grow"><span>Current PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={current} onChange={digits(setCurrent)} /></label>
              <label className="field grow"><span>New PIN</span><input className="mono" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={digits(setPin)} /></label>
            </div>
            <ErrorNote>{error}</ErrorNote>
            <div><button className="btn" disabled={busy || current.length !== 4 || pin.length !== 4}>Change PIN</button></div>
          </form>
        )}
      </section>

      <section className="section">
        <span className="label">App</span>
        <div className="list">
          {install === "prompt" && <Row icon="install" title="Install Kobo Vault" text="Add it to your home screen or desktop; opens full screen." onClick={doInstall} />}
          {install === "ios" && <Row icon="share" title="Install on iPhone" text="Tap Share, then Add to Home Screen." />}
          {install === "installed" && <Row icon="install" title="Installed" text="You're using the Kobo Vault app." end={<span className="badge pos">Installed</span>} />}
          {user.is_staff && <Row icon="ops" title="Back office" text="Ledger health and money flow" to="/ops" />}
          <Row icon="book" title="API documentation" text="OpenAPI schema and Swagger UI" href={`${API}/api/docs/`} />
          <Row icon="github" title="Source code" text="github.com/emmy1472/kobo-vault" href="https://github.com/emmy1472/kobo-vault" />
          <Row icon="logout" title="Log out" onClick={logout} end={<span />} />
        </div>
      </section>
    </div>
  );
}
