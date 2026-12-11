const ngnFmt = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ngnShort = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", notation: "compact", maximumFractionDigits: 1 });

export const naira = (v: string | number) => ngnFmt.format(Number(v));
export const nairaShort = (v: string | number) => ngnShort.format(Number(v));

/** Signed naira for activity rows: "+₦2,500.00" / "−₦2,500.00". */
export const signedNaira = (v: string | number) => (Number(v) > 0 ? "+" : "−") + naira(Math.abs(Number(v)));

/** Crypto amounts: trim trailing zeros but keep at least 2 decimals. */
export function units(v: string | number, max = 8) {
  const n = Number(v);
  if (n === 0) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: max });
}

export function amountFor(asset: string, v: string | number, signed = false) {
  if (asset === "NGN") return signed ? signedNaira(v) : naira(v);
  const s = `${units(Math.abs(Number(v)))} ${asset}`;
  return signed ? (Number(v) > 0 ? "+" : "−") + s : s;
}

export const pct = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);

export function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-NG", { day: "numeric", month: "short" }) + `, ${time}`;
}

export const longDate = (iso: string) => new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export const groupNumber = (n: string | null) => (n ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : "");

export const KIND_LABEL: Record<string, string> = {
  transfer: "Transfer", deposit: "Deposit", withdrawal: "Withdrawal", buy: "Crypto buy", sell: "Crypto sell", adjustment: "Adjustment",
};

export const ASSET_COLOR: Record<string, string> = { NGN: "#1f8a5b", BTC: "#f2a93b", ETH: "#6b7fd7", USDT: "#2aa58a", SOL: "#9b5de5" };
