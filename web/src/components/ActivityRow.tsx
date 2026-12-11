import { Fragment } from "react";
import { Link } from "react-router";
import { Activity } from "../lib/api";
import { dayLabel, KIND_LABEL, time } from "../lib/format";
import Icon from "./Icon";
import { Amount, Avatar } from "./ui";

const ICON: Record<string, string> = { deposit: "in", withdrawal: "bank", buy: "swap", sell: "swap", adjustment: "info" };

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

function title(a: Activity) {
  const incoming = Number(a.amount) > 0;
  if (a.kind === "transfer") return a.counterparty || (incoming ? "Transfer in" : "Transfer out");
  if (a.kind === "withdrawal") return a.counterparty ? `Withdrawal to ${a.counterparty}` : "Withdrawal";
  if (a.kind === "deposit") return "Added money";
  return a.description || KIND_LABEL[a.kind];
}

function subtitle(a: Activity) {
  const bits = [time(a.created_at)];
  if (a.kind === "transfer") bits.push(Number(a.amount) > 0 ? "Received" : "Sent");
  else bits.push(KIND_LABEL[a.kind] ?? a.kind);
  if (a.kind === "transfer" && a.description && a.description !== "Transfer") bits.push(a.description);
  return bits.join(" · ");
}

export default function ActivityRow({ a, extra = [], hidden }: { a: Activity; extra?: Activity[]; hidden?: boolean }) {
  const incoming = Number(a.amount) > 0;
  return (
    <Link to={`/tx/${a.entry_id}`} className="list-row">
      {a.kind === "transfer" && a.counterparty
        ? <Avatar name={a.counterparty} size={38} />
        : <span className="kind-icon" style={{ width: 38, height: 38 }}><Icon name={ICON[a.kind] ?? "list"} size={18} /></span>}
      <span className="grow">
        <span className="title" style={{ display: "block" }}>{title(a)}</span>
        <span className="sub" style={{ display: "block" }}>{subtitle(a)}</span>
      </span>
      <span className="end">
        <span className={incoming ? "pos" : ""}><Amount asset={a.asset} value={a.amount} signed hidden={hidden} /></span>
        {extra.map((x) => <span key={x.id} className="sub"><Amount asset={x.asset} value={x.amount} signed hidden={hidden} /></span>)}
      </span>
    </Link>
  );
}

/** Activity grouped under day headings (Today, Yesterday, Mon 8 Dec). */
export function ActivityList({ items, hidden }: { items: Activity[]; hidden?: boolean }) {
  const groups = groupByEntry(items);
  let last = "";
  return (
    <div className="list">
      {groups.map((g) => {
        const day = dayLabel(g.main.created_at);
        const head = day !== last ? (last = day) : null;
        return (
          <Fragment key={g.main.id}>
            {head && <div className="day-head">{head}</div>}
            <ActivityRow a={g.main} extra={g.extra} hidden={hidden} />
          </Fragment>
        );
      })}
    </div>
  );
}
