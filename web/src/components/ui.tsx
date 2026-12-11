import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ASSET_COLOR, initials } from "../lib/format";
import Icon from "./Icon";

/* ---- toasts ---------------------------------------------------------------- */
type Toast = { id: number; text: string; kind?: "error" };
const ToastCtx = createContext<(text: string, kind?: "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind?: "error") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind ?? ""}`}>{t.kind === "error" ? <Icon name="alert" size={16} /> : <Icon name="check" size={16} />}{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---- small pieces ------------------------------------------------------------ */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">{initials(name)}</span>;
}

export function AssetIcon({ code, size = 36 }: { code: string; size?: number }) {
  const glyph: Record<string, string> = { NGN: "₦", BTC: "₿", ETH: "Ξ", USDT: "₮", SOL: "◎" };
  return (
    <span className="asset-icon" style={{ width: size, height: size, fontSize: size * 0.46, background: `${ASSET_COLOR[code] ?? "#64748b"}1f`, color: ASSET_COLOR[code] ?? "#64748b" }} aria-hidden="true">
      {glyph[code] ?? code[0]}
    </span>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="spinner-wrap" role="status"><span className="spinner" /><span className="sr-only">{label}</span></div>;
}

export function Empty({ icon = "list", title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Icon name={icon} size={22} /></span><b>{title}</b>{children && <p>{children}</p>}</div>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <div className="note error" role="alert"><Icon name="alert" size={16} /><span>{children}</span></div> : null;
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn ghost xs" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      <Icon name={done ? "check" : "copy"} size={14} />{done ? "Copied" : label}
    </button>
  );
}

export function PageHead({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      {back && <Link to={back} className="btn ghost sm back" aria-label="Back"><Icon name="back" size={18} /></Link>}
      <div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>
      <span className="spacer" />
      {actions}
    </header>
  );
}

/* ---- sparkline ---------------------------------------------------------------- */
export function Sparkline({ data, width = 120, height = 36, color }: { data: number[]; width?: number; height?: number; color?: string }) {
  if (data.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 3 - ((v - min) / span) * (height - 6)]);
  const up = data[data.length - 1] >= data[0];
  const stroke = color ?? (up ? "var(--pos)" : "var(--neg)");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="spark">
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/* ---- modal + PIN pad ---------------------------------------------------------- */
export function Modal({ children, onClose, label, wide }: { children: ReactNode; onClose?: () => void; label: string; wide?: boolean }) {
  useEffect(() => {
    if (!onClose) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => onClose && e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

/** 4-digit PIN entry. Calls onSubmit(pin); shows the server's error (attempts left / locked) and clears. */
export function PinModal({ title, summary, onSubmit, onClose, hint }: {
  title: string; summary?: ReactNode; hint?: string;
  onSubmit: (pin: string) => Promise<void>; onClose: () => void;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const submit = async (value: string) => {
    setBusy(true); setError(null);
    try { await onSubmit(value); }
    catch (e: any) { setError(e.message); setPin(""); input.current?.focus(); }
    finally { setBusy(false); }
  };
  const press = (d: string) => {
    if (busy) return;
    const next = d === "del" ? pin.slice(0, -1) : (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4 && d !== "del") submit(next);
  };

  return (
    <Modal label={title} onClose={busy ? undefined : onClose}>
      <div className="pin-modal">
        <button className="btn ghost sm close" onClick={onClose} disabled={busy} aria-label="Cancel"><Icon name="x" /></button>
        <span className="pin-lock"><Icon name="lock" size={20} /></span>
        <h2>{title}</h2>
        {summary && <div className="pin-summary">{summary}</div>}
        <label className="sr-only" htmlFor="pin-input">Transaction PIN</label>
        <input id="pin-input" ref={input} className="pin-hidden" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={pin}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); setPin(v); if (v.length === 4) submit(v); }} disabled={busy} />
        <div className={`pin-dots ${error ? "shake" : ""}`} onClick={() => input.current?.focus()} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? "on" : ""} />)}
        </div>
        {busy ? <p className="muted center">Processing…</p> : error ? <p className="pin-error" role="alert">{error}</p> : <p className="muted center">{hint ?? "Enter your 4-digit transaction PIN"}</p>}
        <div className="pinpad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) => d === "" ? <span key={i} /> : (
            <button key={i} type="button" onClick={() => press(d)} disabled={busy} aria-label={d === "del" ? "Delete" : d}>
              {d === "del" ? <Icon name="back" size={18} /> : d}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
