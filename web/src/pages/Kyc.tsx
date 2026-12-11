import { FormEvent, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import { ErrorNote, Money, Notice, PageHead, Spinner, useToast } from "../components/ui";
import { api, session, User } from "../lib/api";
import { useApi } from "../lib/hooks";

type Limits = { single: string; daily: string; max_balance: string | null };
type Kyc = {
  tier: number; limits: Limits; spent_today: string; remaining_today: string; can_trade_crypto: boolean;
  tiers: Record<string, Limits>;
  profile: { bvn_last4: string; nin_last4: string; date_of_birth: string | null; address: string; tier2_verified_at: string | null; tier3_verified_at: string | null };
};

const NEEDS: Record<string, string> = { "1": "Email and phone", "2": "BVN and date of birth", "3": "NIN and address" };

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

  if (!kyc.data) return <div className="page narrow"><PageHead title="Verification" back="/settings" /><Spinner /></div>;
  const k = kyc.data;
  const used = Number(k.spent_today), daily = Number(k.limits.daily);

  return (
    <div className="page narrow">
      <PageHead title="Verification" sub="Your tier sets how much you can send and hold, like a Nigerian bank's KYC levels." back="/settings" />

      <section className="section">
        <div className="section-head"><h2>Sent today</h2><span className="badge">Tier {k.tier}</span></div>
        <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={daily} aria-valuenow={used} aria-label="Daily limit used">
          <div style={{ width: `${Math.min(100, (used / daily) * 100)}%` }} />
        </div>
        <div className="row between small" style={{ marginTop: 8 }}>
          <span><Money value={used} /> sent</span>
          <span className="muted"><Money value={k.remaining_today} /> left of <Money value={daily} whole /></span>
        </div>
      </section>

      <section className="section">
        <h2 style={{ paddingBottom: 8 }}>Tiers</h2>
        <div className="table-wrap">
          <table className="tier-table">
            <thead><tr><th>Tier</th><th>Needs</th><th className="r">Per transfer</th><th className="r">Per day</th><th className="r hide-sm">Max balance</th></tr></thead>
            <tbody>
              {Object.entries(k.tiers).map(([t, l]) => (
                <tr key={t} className={Number(t) === k.tier ? "current" : ""}>
                  <td>{Number(t) < k.tier ? <Icon name="check" size={14} /> : Number(t) === k.tier ? "●" : ""} {t}</td>
                  <td>{NEEDS[t]}</td>
                  <td className="r"><Money value={l.single} whole /></td>
                  <td className="r"><Money value={l.daily} whole /></td>
                  <td className="r hide-sm">{l.max_balance ? <Money value={l.max_balance} whole /> : "None"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint xs" style={{ marginTop: 8 }}>Crypto trading starts at tier 2.</p>
      </section>

      {k.tier >= 2 && <Link to="/crypto" className="prompt-row"><span className="kind-icon" style={{ width: 36, height: 36 }}><Icon name="chart" size={18} /></span><div className="grow"><b>Crypto trading is unlocked</b><span>Buy and sell BTC, ETH, USDT and SOL.</span></div><Icon name="next" size={16} /></Link>}

      {k.tier === 1 && (
        <form className="stack" onSubmit={submit("kyc/tier2/", { bvn, date_of_birth: dob })}>
          <h2>Upgrade to tier 2</h2>
          <label className="field"><span>BVN</span><input className="mono" inputMode="numeric" maxLength={11} value={bvn} onChange={(e) => setBvn(e.target.value.replace(/\D/g, ""))} placeholder="11 digits" autoComplete="off" /></label>
          <label className="field"><span>Date of birth</span><input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
          <Notice icon="shield">Verification is simulated in this demo, so any 11 digits work. Only a keyed hash and the last 4 digits are stored, never the full number.</Notice>
          <ErrorNote>{error}</ErrorNote>
          <div><button className="btn primary" disabled={busy || bvn.length !== 11 || !dob}>{busy ? "Verifying…" : "Verify BVN"}</button></div>
        </form>
      )}
      {k.tier === 2 && (
        <form className="stack" onSubmit={submit("kyc/tier3/", { nin, address })}>
          <div className="row between"><h2>Upgrade to tier 3</h2><span className="faint small">BVN ••••{k.profile.bvn_last4} verified</span></div>
          <label className="field"><span>NIN</span><input className="mono" inputMode="numeric" maxLength={11} value={nin} onChange={(e) => setNin(e.target.value.replace(/\D/g, ""))} placeholder="11 digits" autoComplete="off" /></label>
          <label className="field"><span>Home address</span><input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House number, street, city" autoComplete="street-address" /></label>
          <ErrorNote>{error}</ErrorNote>
          <div><button className="btn primary" disabled={busy || nin.length !== 11 || address.length < 10}>{busy ? "Verifying…" : "Verify NIN"}</button></div>
        </form>
      )}
      {k.tier === 3 && <Notice icon="checkCircle">Fully verified: BVN ••••{k.profile.bvn_last4}, NIN ••••{k.profile.nin_last4}.</Notice>}
    </div>
  );
}
