import { FormEvent, useState } from "react";
import Icon from "../components/Icon";
import { ErrorNote, PageHead, Spinner, useToast } from "../components/ui";
import { api, session, User } from "../lib/api";
import { naira } from "../lib/format";
import { useApi } from "../lib/hooks";

type Limits = { single: string; daily: string; max_balance: string | null };
type Kyc = {
  tier: number; limits: Limits; spent_today: string; remaining_today: string; can_trade_crypto: boolean;
  tiers: Record<string, Limits>;
  profile: { bvn_last4: string; nin_last4: string; date_of_birth: string | null; address: string; tier2_verified_at: string | null; tier3_verified_at: string | null };
};

const TIER_INFO: Record<string, { title: string; needs: string; perks: string }> = {
  "1": { title: "Tier 1", needs: "Email and phone", perks: "Send and receive naira" },
  "2": { title: "Tier 2", needs: "BVN and date of birth", perks: "Higher limits, no balance cap, crypto trading" },
  "3": { title: "Tier 3", needs: "NIN and home address", perks: "Highest limits" },
};

export default function Kyc() {
  const kyc = useApi<Kyc>("kyc/");
  const toast = useToast();
  const [bvn, setBvn] = useState("");
  const [dob, setDob] = useState("");
  const [nin, setNin] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (path: string, body: object) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const k = await api<Kyc>(path, { body });
      kyc.setData(k);
      session.setUser(await api<User>("me/"));
      toast(`You're now on tier ${k.tier}`);
    } catch (err: any) { setError(err.message); }
    setBusy(false);
  };

  if (!kyc.data) return <div className="page"><PageHead title="Verification" /><Spinner /></div>;
  const k = kyc.data;
  const used = Number(k.spent_today), daily = Number(k.limits.daily);

  return (
    <div className="page narrow">
      <PageHead title="Verification" sub="Higher tiers unlock higher limits, CBN-style." />

      <section className="card">
        <header className="card-head"><h2>Today's sending limit</h2><span className="badge">Tier {k.tier}</span></header>
        <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={daily} aria-valuenow={used} aria-label="Daily limit used">
          <div style={{ width: `${Math.min(100, (used / daily) * 100)}%` }} />
        </div>
        <div className="row between small"><span>{naira(used)} sent today</span><span className="muted">{naira(k.remaining_today)} left of {naira(daily)}</span></div>
      </section>

      <div className="tiers">
        {Object.entries(k.tiers).map(([t, l]) => {
          const state = Number(t) < k.tier ? "done" : Number(t) === k.tier ? "current" : "locked";
          return (
            <section key={t} className={`tier ${state}`}>
              <header><b>{TIER_INFO[t].title}</b>{state !== "locked" ? <span className="badge pos"><Icon name="check" size={12} />{state === "current" ? "Current" : "Done"}</span> : <span className="badge"><Icon name="lock" size={12} />Locked</span>}</header>
              <p className="muted small">{TIER_INFO[t].needs}</p>
              <ul className="small">
                <li>{naira(l.single).replace(".00", "")} per transfer</li>
                <li>{naira(l.daily).replace(".00", "")} a day</li>
                <li>{l.max_balance ? `${naira(l.max_balance).replace(".00", "")} max balance` : "No balance cap"}</li>
              </ul>
              <p className="small">{TIER_INFO[t].perks}</p>
            </section>
          );
        })}
      </div>

      {k.tier === 1 && (
        <form className="card stack" onSubmit={submit("kyc/tier2/", { bvn, date_of_birth: dob })}>
          <header className="card-head"><h2>Upgrade to tier 2</h2></header>
          <label className="field"><span>BVN</span><input className="mono" inputMode="numeric" maxLength={11} value={bvn} onChange={(e) => setBvn(e.target.value.replace(/\D/g, ""))} placeholder="11 digits" /></label>
          <label className="field"><span>Date of birth</span><input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
          <p className="muted small"><Icon name="shield" size={14} /> Verification is simulated in this demo; use any 11 digits. Only a keyed hash and the last 4 digits are stored, never the full number.</p>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary" disabled={busy || bvn.length !== 11 || !dob}>{busy ? "Verifying…" : "Verify BVN"}</button>
        </form>
      )}
      {k.tier === 2 && (
        <form className="card stack" onSubmit={submit("kyc/tier3/", { nin, address })}>
          <header className="card-head"><h2>Upgrade to tier 3</h2><span className="muted small">BVN ••••{k.profile.bvn_last4} verified</span></header>
          <label className="field"><span>NIN</span><input className="mono" inputMode="numeric" maxLength={11} value={nin} onChange={(e) => setNin(e.target.value.replace(/\D/g, ""))} placeholder="11 digits" /></label>
          <label className="field"><span>Home address</span><input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House number, street, city" /></label>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary" disabled={busy || nin.length !== 11 || address.length < 10}>{busy ? "Verifying…" : "Verify NIN"}</button>
        </form>
      )}
      {k.tier === 3 && (
        <section className="card"><p><Icon name="check" size={16} /> Fully verified: BVN ••••{k.profile.bvn_last4}, NIN ••••{k.profile.nin_last4}.</p></section>
      )}
    </div>
  );
}
