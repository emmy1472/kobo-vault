import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { AssetIcon, ErrorNote, Modal, PageHead, PinModal, Sparkline, Spinner } from "../components/ui";
import { api, Market, Receipt, User, Wallet } from "../lib/api";
import { naira, pct, units } from "../lib/format";
import { useApi, useCountdown } from "../lib/hooks";

type Markets = { spread: string; quote_ttl: number; assets: Market[] };
type Quote = { id: string; asset: string; side: "buy" | "sell"; price: string; market_price: string; units: string; naira: string; expires_at: string; spread: string };

export default function Crypto({ user }: { user: User }) {
  const markets = useApi<Markets>("markets/");
  const wallets = useApi<{ wallets: Wallet[] }>("wallets/");
  const [asset, setAsset] = useState("BTC");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Receipt | null>(null);
  const left = useCountdown(quote?.expires_at ?? null);

  // Prices refresh every minute while the page is open.
  useEffect(() => { const t = setInterval(markets.reload, 60_000); return () => clearInterval(t); }, [markets.reload]);

  const m = markets.data?.assets.find((a) => a.asset === asset);
  const bal = (code: string) => Number(wallets.data?.wallets.find((w) => w.asset === code)?.balance ?? 0);
  const canTrade = user.kyc_tier >= 2;

  const estimate = !m || !amount ? null : side === "buy"
    ? `≈ ${units(Number(amount) / Number(m.buy_price))} ${asset}`
    : `≈ ${naira(Number(amount) * Number(m.sell_price))}`;

  const getQuote = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = side === "buy" ? { asset, side, naira: Number(amount).toFixed(2) } : { asset, side, units: amount };
      setQuote(await api<Quote>("markets/quotes/", { body }));
    } catch (err: any) { setError(err.message); }
    setBusy(false);
  };

  const execute = async (pin: string) => {
    try {
      const r = await api<Receipt>("markets/trades/", { body: { quote_id: quote!.id, pin } });
      setPaying(false); setQuote(null); setAmount(""); setDone(r); wallets.reload();
    } catch (e: any) {
      if (e.status === 409) { setPaying(false); setQuote(null); setError("That price expired before you confirmed. Get a fresh quote."); return; }
      throw e;
    }
  };

  return (
    <div className="page">
      <PageHead title="Crypto" sub={markets.data ? `Prices in naira · ${Number(markets.data.spread) * 100}% spread · quotes held ${markets.data.quote_ttl}s` : "Live naira prices"} />

      {!canTrade && (
        <Link to="/kyc" className="nudge gold"><Icon name="shield" /><div><b>Verify your BVN to trade</b><span>Crypto trading needs KYC tier 2. You can still watch prices.</span></div><Icon name="next" /></Link>
      )}

      <div className="grid-trade">
        <section className="card flush">
          {!markets.data ? <Spinner /> : (
            <table className="markets">
              <thead><tr><th>Asset</th><th className="hide-sm">7 days</th><th className="num">Price</th><th className="num">24h</th></tr></thead>
              <tbody>
                {markets.data.assets.map((a) => (
                  <tr key={a.asset} className={a.asset === asset ? "on" : ""} onClick={() => { setAsset(a.asset); setQuote(null); setError(null); }} tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setAsset(a.asset)} aria-selected={a.asset === asset}>
                    <td><div className="asset-cell"><AssetIcon code={a.asset} size={32} /><span><b>{a.name}</b><small className="muted">{a.asset} · you hold {units(bal(a.asset))}</small></span></div></td>
                    <td className="hide-sm"><Sparkline data={a.sparkline} /></td>
                    <td className="num"><b>{naira(a.price)}</b></td>
                    <td className={`num ${Number(a.change_24h) >= 0 ? "pos" : "neg"}`}>{pct(a.change_24h)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {markets.data?.assets.some((a) => a.source === "fallback") && <p className="muted small pad">Live prices are unavailable right now; showing fallback prices.</p>}
        </section>

        <section className="card trade">
          <div className="segmented two">
            <button className={side === "buy" ? "on" : ""} onClick={() => { setSide("buy"); setQuote(null); setAmount(""); }}>Buy</button>
            <button className={side === "sell" ? "on" : ""} onClick={() => { setSide("sell"); setQuote(null); setAmount(""); }}>Sell</button>
          </div>
          {m && (
            <form className="stack" onSubmit={getQuote}>
              <div className="trade-head"><AssetIcon code={asset} /><div><b>{side === "buy" ? "Buy" : "Sell"} {m.name}</b><span className="muted small">{naira(side === "buy" ? m.buy_price : m.sell_price)} per {asset}</span></div></div>
              <label className="field">
                <span>{side === "buy" ? "You pay (₦)" : `You sell (${asset})`}</span>
                <div className="money-input"><span>{side === "buy" ? "₦" : asset}</span>
                  <input inputMode="decimal" placeholder="0.00" value={amount} disabled={!canTrade}
                    onChange={(e) => { setQuote(null); setAmount(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1")); }} /></div>
                <small className="muted">
                  {side === "buy" ? `Naira balance ${naira(bal("NGN"))}` : <>Balance {units(bal(asset))} {asset} <button type="button" className="link" onClick={() => setAmount(String(bal(asset)))}>Max</button></>}
                  {estimate && ` · ${estimate}`}
                </small>
              </label>
              <ErrorNote>{error}</ErrorNote>
              <button className="btn primary block" disabled={!canTrade || busy || !(Number(amount) > 0) || !user.has_pin}>{busy ? "Getting price…" : "Get quote"}</button>
            </form>
          )}
        </section>
      </div>

      {quote && !paying && (
        <Modal label="Your quote" onClose={() => setQuote(null)}>
          <div className="quote">
            <h2>{quote.side === "buy" ? "Buy" : "Sell"} {quote.asset}</h2>
            <dl>
              <div><dt>{quote.side === "buy" ? "You pay" : "You receive"}</dt><dd><b>{naira(quote.naira)}</b></dd></div>
              <div><dt>{quote.side === "buy" ? "You receive" : "You sell"}</dt><dd><b>{units(quote.units)} {quote.asset}</b></dd></div>
              <div><dt>Price</dt><dd>{naira(quote.price)}</dd></div>
              <div><dt>Market price</dt><dd className="muted">{naira(quote.market_price)} (spread {Number(quote.spread) * 100}%)</dd></div>
            </dl>
            <div className={`timer ${left <= 5 ? "warn" : ""}`}>
              <div style={{ width: `${(left / (markets.data?.quote_ttl ?? 30)) * 100}%` }} />
              <span>{left > 0 ? `Price held for ${left}s` : "Price expired"}</span>
            </div>
            <div className="row gap">
              <button className="btn" onClick={() => setQuote(null)}>Cancel</button>
              {left > 0 ? <button className="btn primary grow" onClick={() => setPaying(true)}>Confirm {quote.side}</button>
                : <button className="btn primary grow" onClick={() => getQuote()}><Icon name="refresh" size={16} />Refresh quote</button>}
            </div>
          </div>
        </Modal>
      )}
      {quote && paying && (
        <PinModal title={`Confirm ${quote.side}`} onClose={() => setPaying(false)} onSubmit={execute}
          summary={<><b>{units(quote.units)} {quote.asset}</b><span>for {naira(quote.naira)} · {left}s left</span></>} />
      )}
      {done && (
        <Modal label="Trade complete" onClose={() => setDone(null)}>
          <ReceiptView r={done} />
          <button className="btn primary block" onClick={() => setDone(null)}>Done</button>
        </Modal>
      )}
    </div>
  );
}
