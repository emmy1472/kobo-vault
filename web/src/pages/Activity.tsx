import { useState } from "react";
import { useSearchParams } from "react-router";
import { ActivityList } from "../components/ActivityRow";
import Icon from "../components/Icon";
import { Empty, PageHead, Spinner, useToast } from "../components/ui";
import { Activity as Item, download, Page } from "../lib/api";
import { useApi, useDebounced } from "../lib/hooks";

const KINDS = [["", "All types"], ["transfer", "Transfers"], ["deposit", "Money added"], ["withdrawal", "Withdrawals"], ["buy", "Crypto buys"], ["sell", "Crypto sells"]];
const ASSETS = ["", "NGN", "BTC", "ETH", "USDT", "SOL"];

export default function Activity() {
  const [params] = useSearchParams();
  const [kind, setKind] = useState("");
  const [asset, setAsset] = useState(params.get("asset") ?? "");
  const [direction, setDirection] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const toast = useToast();
  const query = new URLSearchParams(Object.entries({ kind, asset, direction, q: useDebounced(q) }).filter(([, v]) => v)).toString();
  const list = useApi<Page<Item>>(`activity/?${query}&page=${page}`);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.count / 20)) : 1;
  const setF = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { fn(e.target.value); setPage(1); };
  const filtered = !!(kind || asset || direction || q);

  const exportCsv = async () => {
    try { await download(`activity/export.csv?${query}`, "kobo-vault-statement.csv"); toast("Statement downloaded"); }
    catch (e: any) { toast(e.message, "error"); }
  };

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHead title="Activity" sub={list.data ? `${list.data.count.toLocaleString()} posting${list.data.count === 1 ? "" : "s"}` : " "}
        actions={<button className="btn sm" onClick={exportCsv}><Icon name="download" size={16} /><span className="hide-sm">Download </span>CSV</button>} />
      <div className="stack tight">
        <label className="field">
          <span className="sr-only">Search</span>
          <input type="search" placeholder="Search names and notes" value={q} onChange={setF(setQ)} />
        </label>
        <div className="row wrap" style={{ gap: 8 }}>
          <label className="field" style={{ flex: "1 1 140px" }}><span className="sr-only">Type</span><select value={kind} onChange={setF(setKind)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="field" style={{ flex: "1 1 120px" }}><span className="sr-only">Asset</span><select value={asset} onChange={setF(setAsset)}>{ASSETS.map((a) => <option key={a} value={a}>{a || "All assets"}</option>)}</select></label>
          <label className="field" style={{ flex: "1 1 120px" }}><span className="sr-only">Direction</span><select value={direction} onChange={setF(setDirection)}><option value="">In and out</option><option value="in">Money in</option><option value="out">Money out</option></select></label>
        </div>
      </div>
      <section>
        {list.loading && !list.data ? <Spinner /> : list.data?.results.length ? (
          <ActivityList items={list.data.results} />
        ) : (
          <Empty title={filtered ? "No matches" : "No transactions yet"}>{filtered ? "Try a different filter or search." : "Transfers, deposits and trades will show up here."}</Empty>
        )}
      </section>
      {pages > 1 && (
        <div className="pager">
          <button className="btn sm" disabled={page <= 1} onClick={() => { setPage(page - 1); window.scrollTo(0, 0); }}>Newer</button>
          <span className="faint small">Page {page} of {pages}</span>
          <button className="btn sm" disabled={page >= pages} onClick={() => { setPage(page + 1); window.scrollTo(0, 0); }}>Older</button>
        </div>
      )}
    </div>
  );
}
