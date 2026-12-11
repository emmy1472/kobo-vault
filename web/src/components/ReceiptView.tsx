import { Receipt } from "../lib/api";
import { amountFor, groupNumber, KIND_LABEL, longDate, naira, units } from "../lib/format";
import Icon from "./Icon";
import { CopyButton } from "./ui";

/** A receipt card for one journal entry, from the viewer's side. */
export default function ReceiptView({ r }: { r: Receipt }) {
  const m = r.metadata || {};
  const main = r.lines.find((l) => l.asset === "NGN") ?? r.lines[0];
  const incoming = main && Number(main.amount) > 0;
  const rows: [string, string][] = [];
  if (r.kind === "transfer") {
    rows.push([incoming ? "From" : "To", `${incoming ? m.from?.name : m.to?.name} · ${groupNumber(incoming ? m.from?.account_number : m.to?.account_number)}`]);
    if (m.narration) rows.push(["Narration", m.narration]);
  }
  if (r.kind === "withdrawal") {
    rows.push(["To", `${m.bank?.account_name} · ${m.bank?.name}`]);
    rows.push(["Account", m.bank?.account_number]);
    rows.push(["Payout", "Simulated (demo)"]);
  }
  if (r.kind === "deposit") rows.push(["Method", m.method === "demo" ? "Demo funds" : "Card via Paystack (test mode)"]);
  if (r.kind === "buy" || r.kind === "sell") {
    rows.push(["Price", `${naira(m.price)} per ${m.asset}`]);
    rows.push(["Market price", naira(m.market_price)]);
    rows.push(["Spread", `${Number(m.spread) * 100}%`]);
    rows.push([r.kind === "buy" ? "You received" : "You sold", `${units(m.units)} ${m.asset}`]);
  }
  rows.push(["Date", longDate(r.created_at)]);
  rows.push(["Type", KIND_LABEL[r.kind] ?? r.kind]);

  return (
    <div className="receipt">
      <span className="receipt-ok"><Icon name="check" size={26} /></span>
      <span className="muted">{r.kind === "transfer" ? (incoming ? "Money received" : "Transfer successful") : r.description}</span>
      <div className="receipt-amount">{main ? amountFor(main.asset, main.amount, true) : ""}</div>
      {r.lines.length > 1 && (
        <div className="receipt-legs">
          {r.lines.map((l) => <span key={l.asset} className={Number(l.amount) > 0 ? "pos" : ""}>{amountFor(l.asset, l.amount, true)}</span>)}
        </div>
      )}
      <dl>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        <div><dt>Reference</dt><dd className="mono">{r.reference} <CopyButton text={r.reference} label="" /></dd></div>
        {main && <div><dt>Balance after</dt><dd>{amountFor(main.asset, main.balance_after)}</dd></div>}
      </dl>
    </div>
  );
}
