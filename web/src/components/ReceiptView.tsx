import { Receipt } from "../lib/api";
import { groupNumber, KIND_LABEL, longDate, units } from "../lib/format";
import Icon from "./Icon";
import { Amount, CopyButton, Money } from "./ui";

/** A receipt for one journal entry, from the viewer's side. */
export default function ReceiptView({ r }: { r: Receipt }) {
  const m = r.metadata || {};
  const main = r.lines.find((l) => l.asset === "NGN") ?? r.lines[0];
  const incoming = main && Number(main.amount) > 0;
  const rows: [string, React.ReactNode][] = [];
  if (r.kind === "transfer") {
    const p = incoming ? m.from : m.to;
    rows.push([incoming ? "From" : "To", <>{p?.name} <span className="faint mono">{groupNumber(p?.account_number)}</span></>]);
    if (m.narration && m.narration !== "Transfer") rows.push(["Note", m.narration]);
  }
  if (r.kind === "withdrawal") {
    rows.push(["To", `${m.bank?.account_name} · ${m.bank?.name}`]);
    rows.push(["Account", <span className="mono">{m.bank?.account_number}</span>]);
    rows.push(["Payout", "Simulated (demo)"]);
  }
  if (r.kind === "deposit") rows.push(["Method", m.method === "demo" ? "Demo naira" : "Card via Paystack (test mode)"]);
  if (r.kind === "buy" || r.kind === "sell") {
    rows.push([r.kind === "buy" ? "Bought" : "Sold", `${units(m.units)} ${m.asset}`]);
    rows.push(["Price", <><Money value={m.price} /> per {m.asset}</>]);
    rows.push(["Market price", <><Money value={m.market_price} /> · {Number(m.spread) * 100}% spread</>]);
  }
  rows.push(["Date", longDate(r.created_at)]);
  rows.push(["Type", KIND_LABEL[r.kind] ?? r.kind]);

  const heading = r.kind === "transfer" ? (incoming ? "Money received" : "Transfer complete") : r.description;
  return (
    <div className="receipt">
      <div className="receipt-top">
        <span className="receipt-status"><Icon name="checkCircle" size={16} weight="fill" />{heading}</span>
        <div className={`receipt-amount ${incoming ? "pos" : ""}`}>{main && <Amount asset={main.asset} value={main.amount} signed />}</div>
        {r.lines.length > 1 && (
          <div className="receipt-legs">{r.lines.filter((l) => l !== main).map((l) => <Amount key={l.asset} asset={l.asset} value={l.amount} signed />)}</div>
        )}
      </div>
      <dl className="dl">
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        <div><dt>Reference</dt><dd><span className="mono">{r.reference}</span><CopyButton text={r.reference} label="" className="btn ghost icon sm no-print" /></dd></div>
        {main && <div><dt>Balance after</dt><dd><Amount asset={main.asset} value={main.balance_after} /></dd></div>}
      </dl>
    </div>
  );
}
