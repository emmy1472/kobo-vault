import { Link } from "react-router";
import { ActivityList } from "../components/ActivityRow";
import BalanceChart from "../components/BalanceChart";
import Icon from "../components/Icon";
import InstallPrompt from "../components/InstallPrompt";
import { Amount, AssetMark, CopyButton, Empty, Money, Skeleton, Spinner } from "../components/ui";
import { Activity, Page, User, Wallet } from "../lib/api";
import { groupNumber, pct } from "../lib/format";
import { useApi, useHidden } from "../lib/hooks";

export default function Home({ user }: { user: User }) {
  const wallets = useApi<{ total_value_ngn: string; wallets: Wallet[] }>("wallets/");
  const recent = useApi<Page<Activity>>("activity/?page_size=12");
  const history = useApi<Page<Activity>>("activity/?asset=NGN&page_size=100");
  const [hidden, toggle] = useHidden();

  const ngn = wallets.data?.wallets.find((w) => w.asset === "NGN");
  const coins = wallets.data?.wallets.filter((w) => w.kind === "crypto") ?? [];
  const coinValue = coins.reduce((s, w) => s + Number(w.value_ngn), 0);
  const points = (history.data?.results ?? []).slice().reverse().map((a) => ({ t: new Date(a.created_at).getTime(), v: Number(a.balance_after) }));
  const account = ngn?.account_number ?? user.account_number;

  const todo = [
    !user.has_pin && { to: "/settings", icon: "lock", title: "Set a transaction PIN", text: "It approves every transfer, withdrawal and trade." },
    user.kyc_tier === 1 && { to: "/kyc", icon: "shield", title: "Verify your BVN", text: "Raises your limits and unlocks crypto trading." },
  ].filter(Boolean) as { to: string; icon: string; title: string; text: string }[];

  return (
    <div className="page">
      <section className="balance">
        <div>
          <div className="balance-label">
            Total balance
            <button className="btn ghost icon sm" onClick={toggle} aria-label={hidden ? "Show balances" : "Hide balances"} aria-pressed={hidden}>
              <Icon name={hidden ? "eyeOff" : "eye"} size={16} />
            </button>
          </div>
          <div className="balance-amount">
            {wallets.data ? <Money value={wallets.data.total_value_ngn} hidden={hidden} /> : <Skeleton w={260} h={44} />}
          </div>
          <div className="balance-meta">
            {wallets.data && <span>Naira <Money value={ngn?.balance ?? 0} hidden={hidden} /> · Crypto <Money value={coinValue} hidden={hidden} /></span>}
            {account && <span className="acct">Account <span className="mono">{groupNumber(account)}</span><CopyButton text={account} label="" className="btn ghost icon sm" /></span>}
          </div>
        </div>
        <div className="actions">
          <Link to="/send" className="btn primary"><Icon name="send" size={16} />Send</Link>
          <Link to="/add-money" className="btn"><Icon name="plus" size={16} />Add money</Link>
          <Link to="/withdraw" className="btn"><Icon name="bank" size={16} />Withdraw</Link>
        </div>
      </section>

      <InstallPrompt />

      {todo.length > 0 && (
        <section className="stack tight" aria-label="Finish setting up">
          {todo.map((t) => (
            <Link key={t.to} to={t.to} className="prompt-row">
              <span className="kind-icon" style={{ width: 36, height: 36 }}><Icon name={t.icon} size={18} /></span>
              <div className="grow"><b>{t.title}</b><span>{t.text}</span></div>
              <Icon name="next" size={16} />
            </Link>
          ))}
        </section>
      )}

      <div className="cols">
        <section className="section">
          <div className="section-head"><h2>Recent activity</h2><Link to="/activity" className="link small">View all</Link></div>
          {recent.loading && !recent.data ? <Spinner /> : recent.data?.results.length ? (
            <ActivityList items={recent.data.results} hidden={hidden} />
          ) : (
            <Empty title="No transactions yet" action={<Link to="/add-money" className="btn sm">Add money</Link>}>Fund your account with free demo naira to get started.</Empty>
          )}
        </section>

        <div className="stack" style={{ gap: 32 }}>
          <section className="section">
            <div className="section-head"><h2>Naira balance</h2><span className="faint small">Last 14 days</span></div>
            {history.loading && !history.data ? <Spinner /> : <BalanceChart points={points} hidden={hidden} />}
          </section>

          <section className="section">
            <div className="section-head"><h2>Holdings</h2><Link to="/crypto" className="link small">Trade</Link></div>
            {!wallets.data ? <Spinner /> : (
              <div className="list">
                {wallets.data.wallets.map((w) => (
                  <Link key={w.asset} to={w.kind === "crypto" ? `/crypto?asset=${w.asset}` : "/activity?asset=NGN"} className="list-row">
                    <AssetMark code={w.asset} size={34} />
                    <span className="grow">
                      <span className="title" style={{ display: "block" }}>{w.name}</span>
                      <span className="sub" style={{ display: "block" }}>{w.kind === "crypto" ? <Amount asset={w.asset} value={w.balance} hidden={hidden} /> : "Current account"}</span>
                    </span>
                    <span className="end">
                      <Money value={w.value_ngn} hidden={hidden} />
                      {w.kind === "crypto" && <span className={`change ${Number(w.change_24h) >= 0 ? "up" : ""}`}>{pct(w.change_24h)}</span>}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
