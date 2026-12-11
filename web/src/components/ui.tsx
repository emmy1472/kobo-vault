import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { NumericFormat } from "react-number-format";
import { Link } from "react-router";
import { ASSET_COLOR, initials, units } from "../lib/format";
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
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind ?? ""}`}><Icon name={t.kind === "error" ? "alert" : "check"} size={16} />{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---- money ---------------------------------------------------------------- */
const NGN = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Naira with the kobo set small. `signed` adds +/− (U+2212), `hidden` masks it. */
export function Money({ value, signed, hidden, whole }: { value: string | number; signed?: boolean; hidden?: boolean; whole?: boolean }) {
  if (hidden) return <span className="money" aria-label="Hidden">₦ ••••••</span>;
  const n = Number(value);
  const parts = NGN.formatToParts(Math.abs(n));
  const main = parts.filter((p) => p.type !== "decimal" && p.type !== "fraction").map((p) => p.value).join("");
  const kobo = parts.find((p) => p.type === "fraction")?.value ?? "00";
  const sign = signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : n < 0 ? "−" : "";
  return (
    <span className="money">
      {sign}{main}{!(whole && kobo === "00") && <span className="kobo">.{kobo}</span>}
    </span>
  );
}

/** Any asset: naira via <Money>, coins as "0.0123 BTC". */
export function Amount({ asset, value, signed, hidden }: { asset: string; value: string | number; signed?: boolean; hidden?: boolean }) {
  if (asset === "NGN") return <Money value={value} signed={signed} hidden={hidden} />;
  if (hidden) return <span className="money">•••• {asset}</span>;
  const n = Number(value);
  const sign = signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : "";
  return <span className="money">{sign}{units(Math.abs(n))} {asset}</span>;
}

/** The big amount input on money screens: ₦ prefix, thousands separators, 2 decimals. */
export function AmountInput({ value, onChange, label, hint, error, max, disabled, autoFocus, suffix, decimals = 2, prefix = "₦" }: {
  value: string; onChange: (v: string) => void; label: string; hint?: ReactNode; error?: ReactNode;
  max?: number; disabled?: boolean; autoFocus?: boolean; suffix?: string; decimals?: number; prefix?: string;
}) {
  return (
    <label className="amount-field">
      <span className="label">{label}</span>
      <NumericFormat
        value={value} onValueChange={(v) => onChange(v.value)} thousandSeparator="," decimalScale={decimals}
        allowNegative={false} prefix={prefix} suffix={suffix} placeholder={`${prefix}0${suffix ?? ""}`} inputMode="decimal"
        isAllowed={(v) => max == null || (v.floatValue ?? 0) <= max} disabled={disabled} autoFocus={autoFocus} aria-invalid={!!error}
      />
      {error ? <span className="hint danger" role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}

/* ---- small pieces ------------------------------------------------------------ */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{initials(name)}</span>;
}

/** Coin mark: ticker letters on the asset's fixed colour (identity, never rank). */
export function AssetMark({ code, size = 36 }: { code: string; size?: number }) {
  const label: Record<string, string> = { NGN: "₦", BTC: "₿", ETH: "Ξ", USDT: "₮", SOL: "S" };
  return (
    <span className="mark" style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: ASSET_COLOR[code] ?? "#5b6170" }} aria-hidden="true">
      {label[code] ?? code[0]}
    </span>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="spinner-wrap" role="status"><span className="spinner" /><span className="sr-only">{label}</span></div>;
}

export function Skeleton({ w = 80, h = 14 }: { w?: number | string; h?: number }) {
  return <span className="skeleton" style={{ width: w, height: h }} aria-hidden="true" />;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children && <p>{children}</p>}{action}</div>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <div className="notice error" role="alert"><Icon name="alert" size={16} /><span>{children}</span></div> : null;
}

export function Notice({ children, icon = "info", tone }: { children: ReactNode; icon?: string; tone?: "warn" }) {
  return <div className={`notice ${tone ?? ""}`}><Icon name={icon} size={16} /><span>{children}</span></div>;
}

export function CopyButton({ text, label = "Copy", className = "btn ghost xs" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} aria-label={label || "Copy"} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
    }}>
      <Icon name={done ? "check" : "copy"} size={14} />{label && (done ? "Copied" : label)}
    </button>
  );
}

export function PageHead({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      {back && <Link to={back} className="btn ghost icon back" aria-label="Back"><Icon name="back" size={20} /></Link>}
      <div className="grow"><h1>{title}</h1>{sub && <p className="muted small">{sub}</p>}</div>
      {actions && <div className="row">{actions}</div>}
    </header>
  );
}

/** Radix ToggleGroup as a segmented control: arrow-key navigation and ARIA come with it. */
export function Segmented<T extends string>({ value, onChange, options, label, full }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; disabled?: boolean }[]; label: string; full?: boolean;
}) {
  return (
    <ToggleGroup.Root type="single" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label} className={`segmented ${full ? "full" : ""}`}>
      {options.map((o) => <ToggleGroup.Item key={o.value} value={o.value} disabled={o.disabled}>{o.label}</ToggleGroup.Item>)}
    </ToggleGroup.Root>
  );
}

/* ---- sparkline ---------------------------------------------------------------- */
export function Sparkline({ data, width = 96, height = 28 }: { data: number[]; width?: number; height?: number }) {
  if (data.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`);
  const up = data[data.length - 1] >= data[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="spark">
      <polyline points={pts.join(" ")} fill="none" stroke={up ? "var(--pos)" : "var(--ink-3)"} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/* ---- sheets (native <dialog>: focus trap, Esc, top layer; a bottom sheet on phones) ---- */
export function Modal({ children, onClose, label, wide }: { children: ReactNode; onClose?: () => void; label: string; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const cancel = (e: Event) => { e.preventDefault(); close.current?.(); };
    d.addEventListener("cancel", cancel);
    return () => { d.removeEventListener("cancel", cancel); if (d.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} className={`sheet ${wide ? "wide" : ""}`} aria-label={label}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close.current?.(); }}>
      <div className="grabber" aria-hidden="true" />
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}

export function SheetHead({ title, sub, onClose }: { title: ReactNode; sub?: ReactNode; onClose?: () => void }) {
  return (
    <header className="sheet-head">
      <div><h2>{title}</h2>{sub && <p className="muted small">{sub}</p>}</div>
      {onClose && <button type="button" className="btn ghost icon" onClick={onClose} aria-label="Close"><Icon name="x" /></button>}
    </header>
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
    catch (e: any) { setError(e.message); setPin(""); setTimeout(() => input.current?.focus()); }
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
      <SheetHead title={title} onClose={busy ? undefined : onClose} />
      {summary && <div className="pin-summary">{summary}</div>}
      <label className="sr-only" htmlFor="pin-input">Transaction PIN</label>
      <input id="pin-input" ref={input} className="pin-hidden" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={pin}
        onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); setPin(v); if (v.length === 4) submit(v); }} disabled={busy} />
      <div className={`pin-dots ${error ? "shake" : ""}`} onClick={() => input.current?.focus()} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? "on" : ""} />)}
      </div>
      <p className={`pin-status ${error && !busy ? "error" : ""}`} role={error ? "alert" : undefined}>
        {busy ? "Confirming…" : error ?? hint ?? "Enter your 4-digit transaction PIN"}
      </p>
      <div className="pinpad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) => d === "" ? <span key={i} /> : (
          <button key={i} type="button" onClick={() => press(d)} disabled={busy} aria-label={d === "del" ? "Delete" : d}>
            {d === "del" ? <Icon name="backspace" size={22} /> : d}
          </button>
        ))}
      </div>
    </Modal>
  );
}
