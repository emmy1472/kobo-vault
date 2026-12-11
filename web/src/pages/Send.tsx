import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import { PaymentTabs } from "../components/Layout";
import ReceiptView from "../components/ReceiptView";
import { AmountInput, Avatar, Money, Notice, PageHead, PinModal } from "../components/ui";
import { api, newKey, Receipt, User, Wallet } from "../lib/api";
import { groupNumber, naira } from "../lib/format";
import { useApi, useDebounced } from "../lib/hooks";

type Resolved = { account_number: string; name: string; is_self: boolean };
type Kyc = { tier: number; limits: { single: string; daily: string }; remaining_today: string };

export default function Send({ user }: { user: User }) {
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [narration, setNarration] = useState("");
  const [who, setWho] = useState<Resolved | null>(null);
  const [lookup, setLookup] = useState<"idle" | "busy" | "error">("idle");
  const [lookupErr, setLookupErr] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Receipt | null>(null);
  const key = useMemo(newKey, [number, amount, narration]); // one key per distinct attempt
  const wallets = useApi<{ wallets: Wallet[] }>("wallets/");
  const kyc = useApi<Kyc>("kyc/");
  const recent = useApi<{ name: string; account_number: string }[]>("transfers/recent/");
  const balance = Number(wallets.data?.wallets.find((w) => w.asset === "NGN")?.balance ?? 0);
  const debounced = useDebounced(number, 250);

  useEffect(() => {
    setWho(null);
    if (debounced.length !== 10) { setLookup("idle"); return; }
    let live = true;
    setLookup("busy");
    api<Resolved>(`transfers/resolve/?account_number=${debounced}`)
      .then((r) => { if (live) { setWho(r); setLookup(r.is_self ? "error" : "idle"); setLookupErr(r.is_self ? "That's your own account." : ""); } })
      .catch((e) => { if (live) { setLookup("error"); setLookupErr(e.message); } });
    return () => { live = false; };
  }, [debounced]);

  const amt = Number(amount);
  const single = Number(kyc.data?.limits.single ?? Infinity);
  const left = Number(kyc.data?.remaining_today ?? Infinity);
  const problem = !amount ? null : amt < 100 ? "The minimum transfer is ₦100." : amt > balance ? "That's more than your balance."
    : amt > single ? `Tier ${kyc.data?.tier} can send up to ${naira(single)} per transfer.` : amt > left ? `You can send ${naira(left)} more today.` : null;
  const ready = !!who && !who.is_self && amt >= 100 && !problem;

  const submit = (e: FormEvent) => { e.preventDefault(); if (ready) setConfirming(true); };
  const send = async (pin: string) => {
    const r = await api<Receipt>("transfers/", { body: { account_number: number, amount: amt.toFixed(2), narration, pin, idempotency_key: key } });
    setConfirming(false); setDone(r); wallets.reload(); kyc.reload();
  };

  if (done) {
    return (
      <div className="page narrow">
        <PageHead title="Transfer sent" />
        <ReceiptView r={done} />
        <div className="row">
          <Link to="/" className="btn primary">Done</Link>
          <button className="btn" onClick={() => { setDone(null); setAmount(""); setNarration(""); }}>Send again to {who?.name.split(" ")[0]}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <PageHead title="Payments" />
      <PaymentTabs />
      {!user.has_pin && <Notice icon="lock" tone="warn">You need a transaction PIN to send money. <Link to="/settings" className="link">Set one</Link></Notice>}

      <form className="stack" style={{ gap: 28 }} onSubmit={submit}>
        <div className="stack tight">
          <label className="field">
            <span>Recipient's account number</span>
            <input className="lg" inputMode="numeric" maxLength={10} placeholder="10-digit account number" value={number} autoFocus autoComplete="off"
              onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} aria-describedby="payee" />
          </label>
          <div id="payee" aria-live="polite" style={{ minHeight: 24 }}>
            {lookup === "busy" && <span className="row small faint"><span className="spinner" />Looking up account…</span>}
            {who && !who.is_self && <span className="row small"><Icon name="checkCircle" size={18} weight="fill" /><b>{who.name}</b></span>}
            {lookup === "error" && <span className="small danger">{lookupErr}</span>}
            {lookup === "idle" && !who && <span className="small faint">Kobo Vault accounts only. The name appears once all 10 digits are in.</span>}
          </div>
        </div>

        {!who && !!recent.data?.length && (
          <section className="section">
            <span className="label">Recent</span>
            <div className="list">
              {recent.data.map((p) => (
                <button type="button" key={p.account_number} className="list-row" onClick={() => setNumber(p.account_number)}>
                  <Avatar name={p.name} size={36} />
                  <span className="grow"><span className="title" style={{ display: "block" }}>{p.name}</span><span className="sub mono" style={{ display: "block" }}>{groupNumber(p.account_number)}</span></span>
                  <Icon name="next" size={16} />
                </button>
              ))}
            </div>
          </section>
        )}

        {who && !who.is_self && (
          <>
            <AmountInput label="Amount" value={amount} onChange={setAmount} autoFocus error={problem}
              hint={<>Balance <Money value={balance} />{kyc.data && <> · <Money value={left} whole /> left today</>}</>} />
            <label className="field"><span>Note <em>(optional)</em></span><input maxLength={100} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="What's it for?" /></label>
            <button className="btn primary lg block" disabled={!ready || !user.has_pin}>
              {ready ? <>Send <Money value={amt} /> to {who.name.split(" ")[0]}</> : "Send"}
            </button>
          </>
        )}
      </form>

      {confirming && who && (
        <PinModal title="Approve transfer" onClose={() => setConfirming(false)} onSubmit={send}
          summary={<><Money value={amt} /><span className="to">to {who.name} · {groupNumber(number)}</span></>} />
      )}
    </div>
  );
}
