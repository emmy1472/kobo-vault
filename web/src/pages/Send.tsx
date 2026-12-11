import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { Avatar, ErrorNote, PageHead, PinModal, Spinner } from "../components/ui";
import { api, newKey, Receipt, User, Wallet } from "../lib/api";
import { naira } from "../lib/format";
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
  const [error, setError] = useState<string | null>(null);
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
  const ready = who && !who.is_self && amt >= 100 && !problem;

  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); if (ready) setConfirming(true); };

  const send = async (pin: string) => {
    const r = await api<Receipt>("transfers/", { body: { account_number: number, amount: amt.toFixed(2), narration, pin, idempotency_key: key } });
    setConfirming(false); setDone(r); wallets.reload(); kyc.reload();
  };

  if (done) {
    return (
      <div className="page narrow">
        <PageHead title="Sent" back="/" />
        <section className="card"><ReceiptView r={done} /></section>
        <div className="row gap">
          <button className="btn" onClick={() => { setDone(null); setAmount(""); setNarration(""); }}>Send again</button>
          <Link to="/" className="btn primary">Done</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <PageHead title="Send money" sub="To any Kobo Vault account, instantly." back="/" />
      {!user.has_pin && <div className="note"><Icon name="lock" size={16} /><span>You need a transaction PIN to send money. <Link to="/settings">Set it in Settings</Link>.</span></div>}
      <form className="card stack" onSubmit={submit}>
        <label className="field">
          <span>Account number</span>
          <input className="mono big" inputMode="numeric" maxLength={10} placeholder="10 digits" value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} autoFocus />
        </label>
        <div className="resolve" aria-live="polite">
          {lookup === "busy" && <Spinner label="Looking up account" />}
          {who && !who.is_self && <div className="payee"><Avatar name={who.name} size={32} /><b>{who.name}</b><Icon name="check" size={16} /></div>}
          {lookup === "error" && <span className="neg small">{lookupErr}</span>}
        </div>
        {!who && lookup !== "busy" && !!recent.data?.length && (
          <div className="payees">
            <span className="label">Recent</span>
            {recent.data.map((p) => (
              <button type="button" key={p.account_number} className="payee-chip" onClick={() => setNumber(p.account_number)}>
                <Avatar name={p.name} size={26} /><span><b>{p.name}</b><small className="mono">{p.account_number}</small></span>
              </button>
            ))}
          </div>
        )}
        <label className="field">
          <span>Amount</span>
          <div className="money-input"><span>₦</span><input inputMode="decimal" placeholder="0.00" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"))} /></div>
          <small className={problem ? "neg" : "muted"}>{problem ?? `Balance ${naira(balance)}${kyc.data ? ` · ${naira(left)} left today` : ""}`}</small>
        </label>
        <label className="field"><span>Narration <em>(optional)</em></span><input maxLength={100} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="What's it for?" /></label>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn primary block" disabled={!ready || !user.has_pin}>Continue</button>
      </form>

      {confirming && who && (
        <PinModal title="Confirm transfer" onClose={() => setConfirming(false)} onSubmit={send}
          summary={<><b>{naira(amt)}</b><span>to {who.name} · {number}</span></>} />
      )}
    </div>
  );
}
