import { useState } from "react";
import ActivityRow, { groupByEntry } from "../components/ActivityRow";
import Icon from "../components/Icon";
import { Empty, PageHead, Spinner, useToast } from "../components/ui";
import { Activity as Item, download, Page } from "../lib/api";
import { useApi, useDebounced } from "../lib/hooks";

const KINDS = [["", "All types"], ["transfer", "Transfers"], ["deposit", "Deposits"], ["withdrawal", "Withdrawals"], ["buy", "Crypto buys"], ["sell", "Crypto sells"]];
const ASSETS = ["", "NGN", "BTC", "ETH", "USDT", "SOL"];

export default function Activity() {
  const [kind, setKind] = useState("");
  const [asset, setAsset] = useState("");
  const [direction, setDirection] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const toast = useToast();
  const query = new URLSearchParams(Object.entries({ kind, asset, direction, q: useDebounced(q) }).filter(([, v]) => v)).toString();
  const list = useApi<Page<Item>>(`activity/?${query}&page=${page}`);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.count / 20)) : 1;
  const setF = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { fn(e.target.value); setPage(1); };

  const exportCsv = async () => {
    try { await download(`activity/export.csv?${query}`, "kobo-vault-statement.csv"); toast("Statement downloaded"); }
    catch (e: any) { toast(e.message, "error"); }
  };

  return (
    <div className="page">
      <PageHead title="Activity" sub={list.data ? `${list.data.count} ledger posting${list.data.count === 1 ? "" : "s"}` : " "}
        actions={<button className="btn sm" onClick={exportCsv}><Icon name="download" size={16} />Statement (CSV)</button>} />
      <div className="filters">
        <label className="search"><Icon name="search" size={16} /><input placeholder="Search narration" value={q} onChange={setF(setQ)} aria-label="Search" /></label>
        <select value={kind} onChange={setF(setKind)} aria-label="Type">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={asset} onChange={setF(setAsset)} aria-label="Asset">{ASSETS.map((a) => <option key={a} value={a}>{a || "All assets"}</option>)}</select>
        <select value={direction} onChange={setF(setDirection)} aria-label="Direction"><option value="">In &amp; out</option><option value="in">Money in</option><option value="out">Money out</option></select>
      </div>
      <section className="card">
        {list.loading && !list.data ? <Spinner /> : list.data?.results.length ? (
          <div className="activity">{groupByEntry(list.data.results).map((g) => <ActivityRow key={g.main.id} a={g.main} extra={g.extra} />)}</div>
        ) : <Empty title="Nothing here">No transactions match these filters.</Empty>}
      </section>
      {pages > 1 && (
        <div className="pager">
          <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="muted">Page {page} of {pages}</span>
          <button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
