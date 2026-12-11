import { FormEvent, useMemo, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { ErrorNote, PageHead, PinModal } from "../components/ui";
import { api, newKey, Receipt, User, Wallet } from "../lib/api";
import { naira } from "../lib/format";
import { useApi } from "../lib/hooks";

const BANKS = ["Access Bank", "First Bank", "GTBank", "Kuda", "Moniepoint", "OPay", "PalmPay", "Stanbic IBTC", "UBA", "Wema Bank", "Zenith Bank"];

export default function Withdraw({ user }: { user: User }) {
  const [f, setF] = useState({ bank_name: BANKS[0], account_number: "", account_name: user.full_name, amount: "" });
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = useMemo(newKey, [f]);
  const wallets = useApi<{ wallets: Wallet[] }>("wallets/");
  const balance = Number(wallets.data?.wallets.find((w) => w.asset === "NGN")?.balance ?? 0);
  const amt = Number(f.amount);
  const problem = !f.amount ? null : amt < 100 ? "The minimum is ₦100." : amt > balance ? "That's more than your balance." : null;
  const ready = f.account_number.length === 10 && f.account_name.trim() && amt >= 100 && !problem;

  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); if (ready) setConfirming(true); };
  const go = async (pin: string) => {
    const r = await api<Receipt>("withdrawals/", { body: { ...f, amount: amt.toFixed(2), pin, idempotency_key: key } });
    setConfirming(false); setDone(r); wallets.reload();
  };

  if (done) {
    return (
      <div className="page narrow">
        <PageHead title="Withdrawal sent" back="/" />
        <section className="card"><ReceiptView r={done} /></section>
        <Link to="/" className="btn primary block">Done</Link>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <PageHead title="Withdraw" sub="Send naira to an account at another bank." back="/" />
      <div className="note"><Icon name="alert" size={16} /><span>Payouts are simulated in this demo: the money leaves your Kobo Vault balance, but no real bank is paid.</span></div>
      <form className="card stack" onSubmit={submit}>
        <label className="field"><span>Bank</span>
          <select value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })}>{BANKS.map((b) => <option key={b}>{b}</option>)}</select>
        </label>
        <label className="field"><span>Account number</span>
          <input className="mono" inputMode="numeric" maxLength={10} value={f.account_number} placeholder="10 digits"
            onChange={(e) => setF({ ...f, account_number: e.target.value.replace(/\D/g, "") })} />
        </label>
        <label className="field"><span>Account name</span><input value={f.account_name} onChange={(e) => setF({ ...f, account_name: e.target.value })} /></label>
        <label className="field"><span>Amount</span>
          <div className="money-input"><span>₦</span><input inputMode="decimal" placeholder="0.00" value={f.amount}
            onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1") })} /></div>
          <small className={problem ? "neg" : "muted"}>{problem ?? `Balance ${naira(balance)}`}</small>
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn primary block" disabled={!ready || !user.has_pin}>Continue</button>
      </form>
      {confirming && (
        <PinModal title="Confirm withdrawal" onClose={() => setConfirming(false)} onSubmit={go}
          summary={<><b>{naira(amt)}</b><span>to {f.account_name} · {f.bank_name}</span></>} />
      )}
    </div>
  );
}
