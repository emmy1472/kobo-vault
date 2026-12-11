import { Link } from "react-router";
import ActivityRow, { groupByEntry } from "../components/ActivityRow";
import BalanceChart from "../components/BalanceChart";
import Icon from "../components/Icon";
import { AssetIcon, CopyButton, Empty, Spinner } from "../components/ui";
import { Activity, Page, User, Wallet } from "../lib/api";
import { amountFor, groupNumber, naira, pct } from "../lib/format";
import { useApi, useHidden } from "../lib/hooks";

const ACTIONS = [
  { to: "/send", icon: "send", label: "Send" },
  { to: "/add-money", icon: "plus", label: "Add money" },
  { to: "/withdraw", icon: "bank", label: "Withdraw" },
  { to: "/crypto", icon: "swap", label: "Trade" },
];

export default function Home({ user }: { user: User }) {
  const wallets = useApi<{ total_value_ngn: string; wallets: Wallet[] }>("wallets/");
  const recent = useApi<Page<Activity>>("activity/?page_size=10");
  const history = useApi<Page<Activity>>("activity/?asset=NGN&page_size=100");
  const [hidden, toggle] = useHidden();

  const ngn = wallets.data?.wallets.find((w) => w.asset === "NGN");
  const crypto = wallets.data?.wallets.filter((w) => w.kind === "crypto") ?? [];
  const cryptoValue = crypto.reduce((s, w) => s + Number(w.value_ngn), 0);
  const points = (history.data?.results ?? []).slice().reverse().map((a) => ({ t: new Date(a.created_at).getTime(), v: Number(a.balance_after) }));
  const mask = (s: string) => (hidden ? "₦ ••••••" : s);
  const first = user.full_name.split(" ")[0];

  return (
    <div className="page">
      <header className="greet">
        <div><span className="muted">{greeting()},</span><h1>{first}</h1></div>
      </header>

      {!user.has_pin && (
        <Link to="/settings" className="nudge"><Icon name="lock" /><div><b>Set your transaction PIN</b><span>You need it to send money or trade.</span></div><Icon name="next" /></Link>
      )}
      {user.kyc_tier === 1 && (
        <Link to="/kyc" className="nudge gold"><Icon name="shield" /><div><b>Verify your BVN to unlock crypto</b><span>Tier 1 sends up to ₦50,000 per transfer.</span></div><Icon name="next" /></Link>
      )}

      <section className="balance-card">
        <div className="bc-top">
          <span>Total balance</span>
          <button className="btn ghost xs on-dark" onClick={toggle} aria-label={hidden ? "Show balances" : "Hide balances"}>
            <Icon name={hidden ? "eye" : "eyeOff"} size={15} />{hidden ? "Show" : "Hide"}
          </button>
        </div>
        {wallets.loading && !wallets.data ? <div className="bc-amount">…</div> : (
          <div className="bc-amount">{mask(naira(wallets.data?.total_value_ngn ?? 0))}</div>
        )}
        <div className="bc-split">
          <span><i style={{ background: "#3ecf8e" }} />Naira {mask(naira(ngn?.balance ?? 0))}</span>
          <span><i style={{ background: "#e8b44c" }} />Crypto {mask(naira(cryptoValue))}</span>
        </div>
        {ngn?.account_number && (
          <div className="bc-account">
            <div><span>Account number</span><b className="mono">{groupNumber(ngn.account_number)}</b></div>
            <CopyButton text={ngn.account_number} />
          </div>
        )}
      </section>

      <nav className="quick" aria-label="Quick actions">
        {ACTIONS.map((a) => <Link key={a.to} to={a.to} className="quick-item"><span><Icon name={a.icon} size={20} /></span>{a.label}</Link>)}
      </nav>

      <div className="grid-2">
        <section className="card">
          <header className="card-head"><h2>Naira balance</h2><span className="muted small">last 14 days</span></header>
          {history.loading && !history.data ? <Spinner /> : <BalanceChart points={points} hidden={hidden} />}
        </section>

        <section className="card">
          <header className="card-head"><h2>Wallets</h2><Link to="/crypto" className="small">Trade</Link></header>
          {!wallets.data ? <Spinner /> : (
            <ul className="wallet-list">
              {wallets.data.wallets.map((w) => (
                <li key={w.asset}>
                  <AssetIcon code={w.asset} />
                  <div className="grow"><b>{w.name}</b><span className="muted">{hidden ? "••••" : amountFor(w.asset, w.balance)}</span></div>
                  <div className="right">
                    <b>{mask(naira(w.value_ngn))}</b>
                    {w.kind === "crypto" && <span className={`small ${Number(w.change_24h) >= 0 ? "pos" : "neg"}`}>{pct(w.change_24h)}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <header className="card-head"><h2>Recent activity</h2><Link to="/activity" className="small">See all</Link></header>
        {recent.loading && !recent.data ? <Spinner /> : recent.data?.results.length ? (
          <div className="activity">{groupByEntry(recent.data.results).map((g) => <ActivityRow key={g.main.id} a={g.main} extra={g.extra} hidden={hidden} />)}</div>
        ) : (
          <Empty icon="list" title="No transactions yet">Add money to get started. Demo funds are free.</Empty>
        )}
      </section>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
