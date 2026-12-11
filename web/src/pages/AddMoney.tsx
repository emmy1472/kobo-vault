import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { ErrorNote, PageHead, Spinner } from "../components/ui";
import { api, Receipt, User } from "../lib/api";
import { naira } from "../lib/format";
import { useApi } from "../lib/hooks";

type Config = { paystack_enabled: boolean; demo_funding: boolean; demo_daily_cap: string; demo_funded_today: string };
type Deposit = { reference: string; amount: string; method: string; status: "pending" | "success" | "failed"; authorization_url: string | null; failure_reason: string | null; receipt: Receipt | null };

const PRESETS = [5000, 20000, 50000, 100000];

export default function AddMoney({ user }: { user: User }) {
  const cfg = useApi<Config>("payments/config/");
  const [params, setParams] = useSearchParams();
  const returning = params.get("reference");
  const [method, setMethod] = useState<"demo" | "paystack">("demo");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Deposit | null>(null);

  useEffect(() => { if (cfg.data?.paystack_enabled && !cfg.data.demo_funding) setMethod("paystack"); }, [cfg.data]);

  // Back from Paystack checkout: confirm the payment with the server (it re-verifies with Paystack).
  useEffect(() => {
    if (!returning) return;
    let tries = 0, live = true;
    const poll = async () => {
      try {
        const d = await api<Deposit>(`deposits/${returning}/`);
        if (!live) return;
        setResult(d);
        if (d.status === "pending" && tries++ < 10) setTimeout(poll, 2000);
      } catch (e: any) { if (live) setError(e.message); }
    };
    poll();
    return () => { live = false; };
  }, [returning]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const d = await api<Deposit>("deposits/", { body: { amount: Number(amount).toFixed(2), method } });
      if (d.method === "paystack" && d.authorization_url) { window.location.href = d.authorization_url; return; }
      setResult(d); cfg.reload();
    } catch (err: any) { setError(err.message); }
    setBusy(false);
  };

  if (result) {
    return (
      <div className="page narrow">
        <PageHead title="Add money" back="/" />
        <section className="card">
          {result.status === "success" && result.receipt ? <ReceiptView r={result.receipt} />
            : result.status === "pending" ? <div className="center stack"><Spinner /><p>Waiting for Paystack to confirm your payment…</p></div>
            : <div className="center stack"><span className="receipt-fail"><Icon name="x" size={26} /></span><p><b>Payment not completed</b></p><p className="muted">{result.failure_reason ?? "The payment was cancelled or failed."}</p></div>}
        </section>
        <div className="row gap">
          <button className="btn" onClick={() => { setResult(null); setAmount(""); setParams({}); }}>Add more</button>
          <Link to="/" className="btn primary">Done</Link>
        </div>
      </div>
    );
  }

  const capLeft = cfg.data ? Number(cfg.data.demo_daily_cap) - Number(cfg.data.demo_funded_today) : 0;
  return (
    <div className="page narrow">
      <PageHead title="Add money" sub={user.kyc_tier === 1 ? "Tier 1 wallets can hold up to ₦300,000." : "Fund your naira wallet."} back="/" />
      {!cfg.data ? <Spinner /> : (
        <form className="card stack" onSubmit={submit}>
          <div className="segmented" role="radiogroup" aria-label="Method">
            {cfg.data.demo_funding && (
              <button type="button" role="radio" aria-checked={method === "demo"} className={method === "demo" ? "on" : ""} onClick={() => setMethod("demo")}>
                <Icon name="gift" /><span><b>Demo funds</b><small>Instant, free</small></span>
              </button>
            )}
            <button type="button" role="radio" aria-checked={method === "paystack"} className={method === "paystack" ? "on" : ""} onClick={() => setMethod("paystack")} disabled={!cfg.data.paystack_enabled}>
              <Icon name="card" /><span><b>Card</b><small>{cfg.data.paystack_enabled ? "Paystack test mode" : "Not configured"}</small></span>
            </button>
          </div>

          <label className="field">
            <span>Amount</span>
            <div className="money-input"><span>₦</span><input inputMode="decimal" placeholder="0.00" value={amount} autoFocus
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"))} /></div>
            {method === "demo" && <small className="muted">{naira(capLeft)} of demo funds left today</small>}
          </label>
          <div className="chips">{PRESETS.map((p) => <button type="button" key={p} className="chip" onClick={() => setAmount(String(p))}>{naira(p).replace(".00", "")}</button>)}</div>

          {method === "paystack" && (
            <div className="note">
              <Icon name="card" size={16} />
              <span>You'll go to Paystack's test checkout. Use test card <b className="mono">4084 0840 8408 4081</b>, any future expiry, CVV <b className="mono">408</b>, PIN <b className="mono">0000</b>, OTP <b className="mono">123456</b> if asked. No real money is charged.</span>
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary block" disabled={busy || !(Number(amount) >= 100)}>
            {busy ? "Working…" : method === "paystack" ? `Pay ${amount ? naira(amount) : ""} with Paystack` : `Add ${amount ? naira(amount) : "funds"}`}
          </button>
        </form>
      )}
    </div>
  );
}
