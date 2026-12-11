const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const KEY = "kv.session";
export const SESSION_EVENT = "kv-session";

export type User = {
  id: number; email: string; full_name: string; phone: string; kyc_tier: 1 | 2 | 3; has_pin: boolean;
  is_staff: boolean; is_demo: boolean; account_number: string | null; date_joined: string;
};
type Session = { access: string; refresh: string; user: User };

export type Wallet = { asset: string; name: string; kind: "fiat" | "crypto"; decimals: number; balance: string; value_ngn: string; account_number: string | null; change_24h: number | null };
export type Activity = { id: number; entry_id: string; reference: string; kind: string; asset: string; amount: string; balance_after: string; description: string; counterparty: string; created_at: string };
export type Receipt = { id: string; reference: string; kind: string; description: string; created_at: string; metadata: any; lines: { asset: string; amount: string; balance_after: string; counterparty: string }[] };
export type Market = { asset: string; name: string; decimals: number; price: string; buy_price: string; sell_price: string; change_24h: number | null; sparkline: number[]; source: string; updated_at: string };
export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export class ApiError extends Error {
  status: number; data: any;
  constructor(status: number, data: any) {
    super(errorText(data) || `Request failed (${status})`);
    this.status = status; this.data = data;
  }
}

/** Turn DRF's error shapes ({detail}, {field: [msgs]}, [msgs]) into one readable sentence. */
export function errorText(data: any): string {
  if (!data) return "";
  if (typeof data === "string") return data.startsWith("<") ? "" : data;
  if (Array.isArray(data)) return data.map(errorText).join(" ");
  if (data.detail) return errorText(data.detail);
  return Object.entries(data).map(([k, v]) => (["non_field_errors", "amount", "pin", "detail", "naira", "units", "account_number"].includes(k) ? "" : `${k.replace(/_/g, " ")}: `) + errorText(v)).join(" ");
}

export const session = {
  get(): Session | null { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } },
  set(s: Session | null) { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); window.dispatchEvent(new Event(SESSION_EVENT)); },
  setUser(user: User) { const s = session.get(); if (s) session.set({ ...s, user }); },
};

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  const s = session.get();
  if (!s) return false;
  refreshing ??= fetch(`${BASE}/api/auth/refresh/`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh: s.refresh }),
  }).then(async (r) => {
    if (!r.ok) { session.set(null); return false; }
    const { access } = await r.json();
    session.set({ ...s, access });
    return true;
  }).catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

async function send(path: string, init: RequestInit, auth: boolean): Promise<Response> {
  const go = () => {
    const headers = new Headers(init.headers);
    headers.set("Accept", headers.get("Accept") || "application/json");
    const s = session.get();
    if (auth && s) headers.set("Authorization", `Bearer ${s.access}`);
    return fetch(`${BASE}/api/${path.replace(/^\//, "")}`, { ...init, headers });
  };
  let res: Response;
  try { res = await go(); } catch { throw new ApiError(0, "Can't reach the server. Check your connection and try again."); }
  if (res.status === 401 && auth && session.get() && (await refresh())) res = await go();
  if (res.status === 401 && auth) session.set(null);
  return res;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const { method = opts.body ? "POST" : "GET", body, auth = true } = opts;
  const res = await send(path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  }, auth);
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** Download a file from an authenticated endpoint. */
export async function download(path: string, filename: string) {
  const res = await send(path, { headers: { Accept: "text/csv" } }, true);
  if (!res.ok) throw new ApiError(res.status, await res.text());
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function login(email: string, password: string): Promise<User> {
  const data = await api<Session>("auth/login/", { body: { email, password }, auth: false });
  session.set(data);
  return data.user;
}

export async function register(body: { full_name: string; email: string; password: string; phone?: string }): Promise<User> {
  const data = await api<Session>("auth/register/", { body, auth: false });
  session.set(data);
  return data.user;
}

export const logout = () => session.set(null);

/** A fresh key per attempt: a retried request (double-click, flaky network) can't move money twice. */
export const newKey = () => crypto.randomUUID();
