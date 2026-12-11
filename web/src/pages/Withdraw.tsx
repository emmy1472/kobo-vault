import { FormEvent, useMemo, useState } from "react";
import { Link } from "react-router";
import { PaymentTabs } from "../components/Layout";
import ReceiptView from "../components/ReceiptView";
import { AmountInput, Money, Notice, PageHead, PinModal } from "../components/ui";
import { api, newKey, Receipt, User, Wallet } from "../lib/api";
import { useApi } from "../lib/hooks";

const BANKS = ["Access Bank", "First Bank", "GTBank", "Kuda", "Moniepoint", "OPay", "PalmPay", "Stanbic IBTC", "UBA", "Wema Bank", "Zenith Bank"];

export default function Withdraw({ user }: { user: User }) {
  const [f, setF] = useState({ bank_name: BANKS[0], account_number: "", account_name: user.full_name, amount: "" });
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Receipt | null>(null);
  const key = useMemo(newKey, [f]);
  const wallets = useApi<{ wallets: Wallet[] }>("wallets/");
  const balance = Number(wallets.data?.wallets.find((w) => w.asset === "NGN")?.balance ?? 0);
  const amt = Number(f.amount);
  const problem = !f.amount ? null : amt < 100 ? "The minimum is ₦100." : amt > balance ? "That's more than your balance." : null;
  const ready = f.account_number.length === 10 && !!f.account_name.trim() && amt >= 100 && !problem;

  const submit = (e: FormEvent) => { e.preventDefault(); if (ready) setConfirming(true); };
  const go = async (pin: string) => {
    const r = await api<Receipt>("withdrawals/", { body: { ...f, amount: amt.toFixed(2), pin, idempotency_key: key } });
    setConfirming(false); setDone(r); wallets.reload();
  };

  if (done) {
    return (
      <div className="page narrow">
        <PageHead title="Withdrawal sent" />
        <ReceiptView r={done} />
        <div className="row"><Link to="/" className="btn primary">Done</Link></div>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <PageHead title="Payments" />
      <PaymentTabs />
      <form className="stack" style={{ gap: 24 }} onSubmit={submit}>
        <AmountInput label="Amount" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} error={problem} hint={<>Available <Money value={balance} /></>} />
        <div className="stack">
          <label className="field"><span>Bank</span>
            <select value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })}>{BANKS.map((b) => <option key={b}>{b}</option>)}</select>
          </label>
          <label className="field"><span>Account number</span>
            <input className="mono" inputMode="numeric" maxLength={10} value={f.account_number} placeholder="10 digits" autoComplete="off"
              onChange={(e) => setF({ ...f, account_number: e.target.value.replace(/\D/g, "") })} />
          </label>
          <label className="field"><span>Account name</span><input value={f.account_name} onChange={(e) => setF({ ...f, account_name: e.target.value })} /></label>
        </div>
        <Notice>Payouts are simulated: the money leaves your Kobo Vault balance and is booked to the payout account, but no real bank is paid.</Notice>
        {!user.has_pin && <Notice icon="lock" tone="warn">Set a transaction PIN first. <Link to="/settings" className="link">Set one</Link></Notice>}
        <button className="btn primary lg block" disabled={!ready || !user.has_pin}>{ready ? <>Withdraw <Money value={amt} /></> : "Withdraw"}</button>
      </form>
      {confirming && (
        <PinModal title="Approve withdrawal" onClose={() => setConfirming(false)} onSubmit={go}
          summary={<><Money value={amt} /><span className="to">to {f.account_name} · {f.bank_name} {f.account_number}</span></>} />
      )}
    </div>
  );
}
