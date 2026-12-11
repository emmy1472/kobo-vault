import http from "k6/http";
import exec from "k6/execution";

/** Stop the whole run with a failing exit code (k6's abort() would only end one iteration). */
export function abort(msg) {
  exec.test.abort(msg);
}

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
  if (r.status !== 200) abort(`login ${email} -> ${r.status} ${r.body}`);
  return r.json("access");
}

/** A brand-new customer, so a run never depends on (or disturbs) the demo accounts' balances. */
export function newCustomer(label, pin) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const password = `Vt9#${Math.random().toString(36).slice(2, 12)}-q`;  // unrelated to the email, or Django refuses it
  const r = post("/auth/register/", { full_name: `k6 ${label}`, email: `k6-${label}-${stamp}@loadtest.kobovault.app`, password });
  if (r.status !== 201) abort(`register ${label} -> ${r.status} ${r.body}`);
  const token = r.json("access");
  if (pin) {
    const p = post("/pin/", { password, pin }, token);
    if (p.status >= 300) abort(`set pin -> ${p.status} ${p.body}`);
  }
  return { token, accountNumber: r.json("user.account_number") };
}

export function nairaBalance(token) {
  const r = http.get(`${API}/wallets/`, auth(token));
  const body = r.json();
  const wallets = Array.isArray(body) ? body : body.wallets;
  return Number(wallets.find((w) => w.asset === "NGN").balance);
}
