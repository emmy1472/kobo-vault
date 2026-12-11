import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import Icon from "../components/Icon";
import ReceiptView from "../components/ReceiptView";
import { Amount, AmountInput, AssetMark, ErrorNote, Modal, Money, Notice, PageHead, PinModal, Segmented, SheetHead, Sparkline, Spinner } from "../components/ui";
import { api, Market, Receipt, User, Wallet } from "../lib/api";
import { pct, units } from "../lib/format";
import { useApi, useCountdown } from "../lib/hooks";

type Markets = { spread: string; quote_ttl: number; assets: Market[] };
type Quote = { id: string; asset: string; side: "buy" | "sell"; price: string; market_price: string; units: string; naira: string; expires_at: string; spread: string };

export default function Crypto({ user }: { user: User }) {
  const markets = useApi<Markets>("markets/");
  const wallets = useApi<{ wallets: Wallet[] }>("wallets/");
  const [params] = useSearchParams();
  const [asset, setAsset] = useState(params.get("asset") ?? "BTC");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Receipt | null>(null);
  const left = useCountdown(quote?.expires_at ?? null);
  const panel = useRef<HTMLElement>(null);

  // Prices refresh every minute while the page is open.
  useEffect(() => { const t = setInterval(markets.reload, 60_000); return () => clearInterval(t); }, [markets.reload]);

  const m = markets.data?.assets.find((a) => a.asset === asset);
  const bal = (code: string) => Number(wallets.data?.wallets.find((w) => w.asset === code)?.balance ?? 0);
  const canTrade = user.kyc_tier >= 2;
  const ttl = markets.data?.quote_ttl ?? 30;

  const amt = Number(amount);
  const estimate = !m || !amt ? null : side === "buy"
    ? <>≈ {units(amt / Number(m.buy_price))} {asset}</>
    : <>≈ <Money value={amt * Number(m.sell_price)} /></>;
  const problem = !amt ? null : side === "buy" ? (amt > bal("NGN") ? "That's more than your naira balance." : null) : amt > bal(asset) ? `You hold ${units(bal(asset))} ${asset}.` : null;

  const pick = (code: string) => {
    setAsset(code); setQuote(null); setError(null); setAmount("");
    // On phones the trade panel sits under the list: bring it into view so the tap visibly does something.
    if (window.matchMedia("(max-width: 1100px)").matches) setTimeout(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // The one thing stopping a trade right now, with the button that fixes it.
  const nairaBal = bal("NGN");
  const blocker = !canTrade
    ? { icon: "shield", title: "Verify your BVN to trade", text: "Crypto needs verification tier 2. In this demo any 11 digits work and it takes a few seconds.", to: "/kyc", cta: "Verify BVN" }
    : !user.has_pin
      ? { icon: "lock", title: "Set a transaction PIN", text: "Every trade is approved with your 4-digit PIN.", to: "/settings", cta: "Set PIN" }
      : side === "buy" && wallets.data && nairaBal < 100
        ? { icon: "plus", title: "Add naira first", text: "You pay for crypto from your naira balance. Demo naira is free and instant.", to: "/add-money", cta: "Add money" }
        : side === "sell" && wallets.data && bal(asset) <= 0
          ? { icon: "info", title: `You don't hold any ${asset}`, text: "Switch to Buy to get some first.", to: null, cta: null }
          : null;

  const getQuote = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = side === "buy" ? { asset, side, naira: amt.toFixed(2) } : { asset, side, units: amount };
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
      <PageHead title="Crypto" sub={markets.data ? `Naira prices · ${Number(markets.data.spread) * 100}% spread · quotes held for ${ttl}s` : " "} />

      <div className="trade-grid">
        <section className="section">
          <div className="section-head"><h2>Markets</h2><span className="faint small">Updates every minute</span></div>
          {!markets.data ? <Spinner /> : (
            <div className="list" role="listbox" aria-label="Choose an asset">
              {markets.data.assets.map((a) => (
                <button key={a.asset} type="button" role="option" aria-selected={a.asset === asset}
                  className={`list-row market-row ${a.asset === asset ? "selected" : ""}`} onClick={() => pick(a.asset)}>
                  <AssetMark code={a.asset} size={36} />
                  <span className="grow">
                    <span className="title" style={{ display: "block" }}>{a.name}</span>
                    <span className="sub" style={{ display: "block" }}>{bal(a.asset) > 0 ? <>You hold {units(bal(a.asset))} {a.asset}</> : a.asset}</span>
                  </span>
                  <span className="spark-cell"><Sparkline data={a.sparkline} /></span>
                  <span className="end">
                    <Money value={a.price} />
                    <span className={`change ${Number(a.change_24h) >= 0 ? "up" : ""}`}>{pct(a.change_24h)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {markets.data?.assets.some((a) => a.source === "fallback") && <p className="faint small">Live prices are unavailable right now; showing fallback prices.</p>}
        </section>

        <section className="panel pad trade-panel" aria-label="Trade" ref={panel}>
          {m && (
            <form className="stack" style={{ gap: 20 }} onSubmit={getQuote}>
              <Segmented full label="Buy or sell" value={side} onChange={(v) => { setSide(v); setQuote(null); setAmount(""); setError(null); }}
                options={[{ value: "buy", label: "Buy" }, { value: "sell", label: "Sell" }]} />
              <div className="row">
                <AssetMark code={asset} size={32} />
                <div className="grow"><b>{m.name}</b><div className="faint small"><Money value={side === "buy" ? m.buy_price : m.sell_price} /> per {asset}</div></div>
              </div>
              {side === "buy" ? (
                <AmountInput key="buy" label="You pay" value={amount} onChange={(v) => { setQuote(null); setAmount(v); }} disabled={!canTrade} error={problem}
                  hint={<>Naira balance <Money value={bal("NGN")} />{estimate && <> · {estimate}</>}</>} />
              ) : (
                <AmountInput key="sell" label="You sell" value={amount} onChange={(v) => { setQuote(null); setAmount(v); }} disabled={!canTrade} error={problem}
                  prefix="" suffix={` ${asset}`} decimals={8}
                  hint={<>Balance {units(bal(asset))} {asset}{bal(asset) > 0 && <> · <button type="button" className="link" onClick={() => setAmount(String(bal(asset)))}>Sell all</button></>}{estimate && <> · {estimate}</>}</>} />
              )}
              <ErrorNote>{error}</ErrorNote>
              {blocker ? (
                <div className="stack tight">
                  <Notice icon={blocker.icon} tone="warn"><b>{blocker.title}.</b> {blocker.text}</Notice>
                  {blocker.to && <Link to={blocker.to} className="btn primary lg block">{blocker.cta}</Link>}
                </div>
              ) : (
                <button className="btn primary lg block" disabled={busy || !(amt > 0) || !!problem}>{busy ? "Getting a price…" : "Get a price"}</button>
              )}
              <p className="faint xs">The quote locks the price for {ttl} seconds. Nothing is bought or sold until you approve it with your PIN.</p>
            </form>
          )}
        </section>
      </div>

      {quote && !paying && (
        <Modal label="Your quote" onClose={() => setQuote(null)}>
          <SheetHead title={`${quote.side === "buy" ? "Buy" : "Sell"} ${quote.asset}`} onClose={() => setQuote(null)} />
          <dl className="dl">
            <div><dt>{quote.side === "buy" ? "You pay" : "You receive"}</dt><dd><Money value={quote.naira} /></dd></div>
            <div><dt>{quote.side === "buy" ? "You receive" : "You sell"}</dt><dd><Amount asset={quote.asset} value={quote.units} /></dd></div>
            <div><dt>Your price</dt><dd><Money value={quote.price} /></dd></div>
            <div><dt>Market price</dt><dd className="muted"><Money value={quote.market_price} /> · {Number(quote.spread) * 100}% spread</dd></div>
          </dl>
          <div className="stack tight">
            <div className={`timer ${left <= 5 ? "warn" : ""}`}><div style={{ width: `${(left / ttl) * 100}%` }} /></div>
            <span className="faint small" aria-live="polite">{left > 0 ? `Price held for ${left}s` : "This price has expired."}</span>
          </div>
          {left > 0 ? <button className="btn primary lg block" onClick={() => setPaying(true)}>Approve {quote.side}</button>
            : <button className="btn primary lg block" onClick={() => getQuote()}><Icon name="refresh" size={16} />Get a new price</button>}
        </Modal>
      )}
      {quote && paying && (
        <PinModal title={`Approve ${quote.side}`} onClose={() => setPaying(false)} onSubmit={execute}
          summary={<><Amount asset={quote.asset} value={quote.units} /><span className="to">for <Money value={quote.naira} /> · {left}s left on this price</span></>} />
      )}
      {done && (
        <Modal label="Trade complete" onClose={() => setDone(null)}>
          <ReceiptView r={done} />
          <button className="btn primary lg block" onClick={() => setDone(null)}>Done</button>
        </Modal>
      )}
    </div>
  );
}
