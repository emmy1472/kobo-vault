import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import Icon from "../components/Icon";
import { PaymentTabs } from "../components/Layout";
import ReceiptView from "../components/ReceiptView";
import { AmountInput, ErrorNote, Money, Notice, PageHead, Spinner } from "../components/ui";
import { api, Receipt, User } from "../lib/api";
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
        <PageHead title={result.status === "success" ? "Money added" : result.status === "pending" ? "Confirming payment" : "Payment not completed"} />
        {result.status === "success" && result.receipt ? <ReceiptView r={result.receipt} />
          : result.status === "pending" ? <div className="row"><span className="spinner" /><p>Waiting for Paystack to confirm your payment…</p></div>
          : <ErrorNote>{result.failure_reason ?? "The payment was cancelled or failed. You weren't charged."}</ErrorNote>}
        <div className="row">
          <Link to="/" className="btn primary">Done</Link>
          <button className="btn" onClick={() => { setResult(null); setAmount(""); setParams({}); }}>Add more</button>
        </div>
      </div>
    );
  }

  const capLeft = cfg.data ? Number(cfg.data.demo_daily_cap) - Number(cfg.data.demo_funded_today) : 0;
  const amt = Number(amount);
  const problem = !amount ? null : amt < 100 ? "The minimum is ₦100." : method === "demo" && amt > capLeft ? "That's over today's demo allowance." : null;

  return (
    <div className="page narrow">
      <PageHead title="Payments" />
      <PaymentTabs />
      {!cfg.data ? <Spinner /> : (
        <form className="stack" style={{ gap: 24 }} onSubmit={submit}>
          <ToggleGroup.Root type="single" value={method} onValueChange={(v) => v && setMethod(v as "demo" | "paystack")} className="options" aria-label="How to add money">
            {cfg.data.demo_funding && (
              <ToggleGroup.Item value="demo" className="option">
                <Icon name="gift" size={20} /><span><b>Demo naira</b><small>Instant and free · <Money value={capLeft} whole /> left today</small></span>
              </ToggleGroup.Item>
            )}
            <ToggleGroup.Item value="paystack" className="option" disabled={!cfg.data.paystack_enabled}>
              <Icon name="card" size={20} /><span><b>Debit card</b><small>{cfg.data.paystack_enabled ? "Paystack test mode" : "Paystack isn't configured"}</small></span>
            </ToggleGroup.Item>
          </ToggleGroup.Root>

          <div className="stack tight">
            <AmountInput label="Amount" value={amount} onChange={setAmount} autoFocus error={problem}
              hint={user.kyc_tier === 1 ? "Tier 1 accounts can hold up to ₦300,000." : undefined} />
            <div className="presets">
              {PRESETS.map((p) => <button type="button" key={p} className="preset" onClick={() => setAmount(String(p))}>₦{p.toLocaleString()}</button>)}
            </div>
          </div>

          {method === "paystack" && (
            <Notice icon="card">
              You'll go to Paystack's test checkout; no real money is charged. Use card <b className="mono">4084 0840 8408 4081</b>, any future expiry,
              CVV <b className="mono">408</b>, PIN <b className="mono">0000</b> and OTP <b className="mono">123456</b>.
            </Notice>
          )}
          <ErrorNote>{error}</ErrorNote>
          <button className="btn primary lg block" disabled={busy || amt < 100 || !!problem}>
            {busy ? "Working…" : method === "paystack" ? <>Pay {amt >= 100 && <Money value={amt} />} with Paystack</> : <>Add {amt >= 100 ? <Money value={amt} /> : "money"}</>}
          </button>
        </form>
      )}
    </div>
  );
}
