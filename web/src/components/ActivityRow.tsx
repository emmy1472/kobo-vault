import { Link } from "react-router";
import { Activity } from "../lib/api";
import { amountFor, KIND_LABEL, when } from "../lib/format";
import Icon from "./Icon";

const ICON: Record<string, string> = { transfer: "send", deposit: "plus", withdrawal: "bank", buy: "swap", sell: "swap", adjustment: "settings" };

/** A trade touches two of your wallets (naira out, coin in): show it as one row, naira leg first. */
export function groupByEntry(items: Activity[]): { main: Activity; extra: Activity[] }[] {
  const groups: { main: Activity; extra: Activity[] }[] = [];
  for (const a of items) {
    const g = groups.find((x) => x.main.entry_id === a.entry_id);
    if (!g) groups.push({ main: a, extra: [] });
    else if (a.asset === "NGN") { g.extra.push(g.main); g.main = a; }
    else g.extra.push(a);
  }
  return groups;
}

export default function ActivityRow({ a, extra = [], hidden }: { a: Activity; extra?: Activity[]; hidden?: boolean }) {
  const incoming = Number(a.amount) > 0;
  const title = a.kind === "transfer" ? (incoming ? `From ${a.counterparty}` : `To ${a.counterparty}`)
    : a.kind === "withdrawal" ? `To ${a.counterparty}` : a.description || KIND_LABEL[a.kind];
  return (
    <Link to={`/tx/${a.entry_id}`} className="activity-row">
      <span className={`act-icon ${incoming ? "in" : "out"}`}><Icon name={ICON[a.kind] ?? "list"} size={17} /></span>
      <span className="act-main">
        <b>{title}</b>
        <span className="muted">{a.kind === "transfer" && a.description !== "Transfer" ? `${a.description} · ` : ""}{when(a.created_at)}</span>
      </span>
      <span className="act-amounts">
        <span className={`act-amount ${incoming ? "pos" : ""}`}>{hidden ? "••••" : amountFor(a.asset, a.amount, true)}</span>
        {extra.map((x) => <small key={x.id} className={Number(x.amount) > 0 ? "pos" : "muted"}>{hidden ? "••••" : amountFor(x.asset, x.amount, true)}</small>)}
      </span>
    </Link>
  );
}
