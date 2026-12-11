import { useState } from "react";
import Icon from "../components/Icon";
import { Money, PageHead, Spinner } from "../components/ui";
import { KIND_LABEL, nairaShort, when } from "../lib/format";
import { useApi } from "../lib/hooks";

type Summary = {
  customers: number; by_tier: Record<string, number>; entries: number;
  volume_by_day: ({ day: string } & Record<string, string>)[];
  recent: { reference: string; kind: string; description: string; created_at: string; by: string | null }[];
  integrity: { ok: boolean; postings_checked: number; accounts_checked: number; unbalanced_entries: string[]; mismatched_accounts: number[];
    assets: { asset: string; customer_balances: string; system_balances: string; net: string }[] };
};

// Fixed categorical order (never cycled): one hue per money-in kind.
const SERIES = [
  { key: "deposit", label: "Deposits", color: "#2a78d6" },
  { key: "transfer", label: "Transfers received", color: "#1f8a5b" },
  { key: "sell", label: "Crypto sells", color: "#b8741f" },
];

export default function Ops() {
  const s = useApi<Summary>("ops/summary/");
  if (!s.data) return <div className="page"><PageHead title="Back office" /><Spinner /></div>;
  const d = s.data, i = d.integrity;
  return (
    <div className="page">
      <PageHead title="Back office" sub="Staff view of ledger health and money flow." actions={<button className="btn sm" onClick={s.reload}><Icon name="refresh" size={16} />Re-run checks</button>} />

      <section className={`health ${i.ok ? "" : "bad"}`} role="status">
        <span className="dot" aria-hidden="true" />
        <div className="stack tight">
          <b>{i.ok ? "Books balance" : "Ledger problem found"}</b>
          <span className="muted small">{i.postings_checked.toLocaleString()} postings across {i.accounts_checked} accounts re-derived from scratch: every entry nets to zero and every cached balance matches its postings.</span>
          {!i.ok && <span className="danger small">Unbalanced entries: {i.unbalanced_entries.length} · mismatched accounts: {i.mismatched_accounts.length}</span>}
        </div>
      </section>

      <div className="stats">
        <div className="stat"><span className="label">Customers</span><b>{d.customers}</b><small className="faint">{Object.entries(d.by_tier).sort().map(([t, n]) => `Tier ${t}: ${n}`).join(" · ")}</small></div>
        <div className="stat"><span className="label">Journal entries</span><b>{d.entries.toLocaleString()}</b></div>
        <div className="stat"><span className="label">Customer naira held</span><b><Money value={i.assets.find((a) => a.asset === "NGN")?.customer_balances ?? 0} /></b></div>
      </div>

      <section className="section">
        <div className="section-head"><h2>Money in, by day</h2><span className="faint small">Naira credited to customer wallets</span></div>
        <VolumeChart rows={d.volume_by_day} />
      </section>

      <div className="cols" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)" }}>
        <section className="panel">
          <div className="section-head" style={{ padding: "16px 20px 0" }}><h2>Assets</h2></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Asset</th><th className="r">Customers</th><th className="r">System</th><th className="r">Net</th></tr></thead>
              <tbody>{i.assets.map((a) => (
                <tr key={a.asset}><td><b>{a.asset}</b></td>
                  <td className="r mono">{Number(a.customer_balances).toLocaleString(undefined, { maximumFractionDigits: 8 })}</td>
                  <td className="r mono">{Number(a.system_balances).toLocaleString(undefined, { maximumFractionDigits: 8 })}</td>
                  <td className={`r mono ${Number(a.net) === 0 ? "pos" : "danger"}`}>{Number(a.net) === 0 ? "0 ✓" : a.net}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <div className="section-head" style={{ padding: "16px 20px 0" }}><h2>Latest entries</h2></div>
          <div className="table-wrap">
            <table className="table">
              <tbody>{d.recent.map((r) => (
                <tr key={r.reference}><td><span className="mono small">{r.reference}</span><div className="faint xs">{KIND_LABEL[r.kind]} · {r.by ?? "system"}</div></td>
                  <td className="small">{r.description}</td><td className="r faint xs">{when(r.created_at)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function VolumeChart({ rows }: { rows: Summary["volume_by_day"] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!rows.length) return <p className="muted">No activity yet.</p>;
  const W = 960, H = 240, B = 22, T = 10;
  const totals = rows.map((r) => SERIES.reduce((s, x) => s + Number(r[x.key] ?? 0), 0));
  const max = Math.max(...totals) * 1.1 || 1;
  const bw = (W / rows.length) * 0.62, gap = W / rows.length;
  return (
    <div className="chart">
      <div className="legend">{SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in by day, stacked by type" onPointerLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - B} y2={H - B} className="axis" />
        {rows.map((r, i) => {
          let y = H - B;
          const x = i * gap + (gap - bw) / 2;
          return (
            <g key={r.day} onPointerEnter={() => setHover(i)}>
              <rect x={i * gap} y={T} width={gap} height={H - B - T} fill="transparent" />
              {SERIES.map((s) => {
                const v = Number(r[s.key] ?? 0);
                if (!v) return null;
                const h = (v / max) * (H - B - T);
                y -= h;
                return <rect key={s.key} x={x} y={y + 1} width={bw} height={Math.max(0, h - 2)} rx="3" fill={s.color} opacity={hover == null || hover === i ? 1 : 0.45} />;
              })}
              {(i % Math.ceil(rows.length / 7) === 0) && <text x={x + bw / 2} y={H - 6} className="tick" textAnchor="middle">{new Date(r.day).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${((hover + 0.5) * gap / W) * 100}%` }}>
          <b>{new Date(rows[hover].day).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}</b>
          {SERIES.map((s) => rows[hover][s.key] && <span key={s.key}><i style={{ background: s.color }} />{s.label}: {nairaShort(rows[hover][s.key])}</span>)}
        </div>
      )}
    </div>
  );
}
