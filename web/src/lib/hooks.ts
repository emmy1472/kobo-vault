import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, session, SESSION_EVENT } from "./api";

export function useSession() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener(SESSION_EVENT, cb); window.addEventListener("storage", cb); return () => { window.removeEventListener(SESSION_EVENT, cb); window.removeEventListener("storage", cb); }; },
    () => localStorage.getItem("kv.session"),
  ) ? session.get() : null;
}

/** GET a resource; re-fetch with reload(). */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try { const d = await api<T>(path); if (n === seq.current) { setData(d); setError(null); } }
    catch (e: any) { if (n === seq.current) setError(e.message); }
    finally { if (n === seq.current) setLoading(false); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Seconds left until `iso`, ticking every second. */
export function useCountdown(iso: string | null) {
  const calc = () => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000)) : 0);
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    if (!iso) return;
    const t = setInterval(() => setLeft(calc()), 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso]);
  return left;
}

/** Hide balances (persists across visits). */
export function useHidden() {
  const [hidden, setHidden] = useState(() => localStorage.getItem("kv.hide") === "1");
  const toggle = () => setHidden((h) => { localStorage.setItem("kv.hide", h ? "0" : "1"); return !h; });
  return [hidden, toggle] as const;
}
