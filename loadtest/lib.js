import http from "k6/http";
import { fail } from "k6";

export const BASE = (__ENV.BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
export const API = `${BASE}/api`;
const JSON_HEADERS = { "Content-Type": "application/json" };

export function auth(token) {
  return { headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` } };
}

export function post(path, body, token) {
  return http.post(`${API}${path}`, JSON.stringify(body), token ? auth(token) : { headers: JSON_HEADERS });
}

export function login(email, password) {
  const r = post("/auth/login/", { email, password });
  if (r.status !== 200) fail(`login ${email} -> ${r.status} ${r.body}`);
  return r.json("access");
}

/** A brand-new customer, so a run never depends on (or disturbs) the demo accounts' balances. */
export function newCustomer(label, pin) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const password = `Load-${stamp}!`;
  const r = post("/auth/register/", { full_name: `k6 ${label}`, email: `k6-${label}-${stamp}@loadtest.kobovault.app`, password });
  if (r.status !== 201) fail(`register ${label} -> ${r.status} ${r.body}`);
  const token = r.json("access");
  if (pin) {
    const p = post("/pin/", { password, pin }, token);
    if (p.status >= 300) fail(`set pin -> ${p.status} ${p.body}`);
  }
  return { token, accountNumber: r.json("user.account_number") };
}

export function nairaBalance(token) {
  const r = http.get(`${API}/wallets/`, auth(token));
  const body = r.json();
  const wallets = Array.isArray(body) ? body : body.wallets;
  return Number(wallets.find((w) => w.asset === "NGN").balance);
}
