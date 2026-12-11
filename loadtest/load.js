// Everyday traffic: customers opening the app, checking balances, history and prices.
//   k6 run loadtest/load.js                      (local API on :8000)
//   k6 run -e BASE_URL=https://kobo-vault-api.vercel.app loadtest/load.js
import http from "k6/http";
import { check, sleep } from "k6";
import { API, auth, login } from "./lib.js";

export const options = {
  scenarios: {
    browsing: {
      executor: "ramping-vus",
      stages: [
        { duration: "20s", target: 10 },
        { duration: "40s", target: 25 },
        { duration: "10s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],              // fewer than 1% errors
    "http_req_duration{name:wallets}": ["p(95)<800"],
    "http_req_duration{name:activity}": ["p(95)<800"],
    "http_req_duration{name:markets}": ["p(95)<800"],
    checks: ["rate>0.99"],
  },
};

export function setup() {
  // One login shared by all virtual users: the login endpoint is rate-limited by design.
  return { token: login(__ENV.EMAIL || "ada@demo.kobovault.app", __ENV.PASSWORD || "KoboDemo2026!") };
}

export default function ({ token }) {
  const a = auth(token);
  const wallets = http.get(`${API}/wallets/`, { ...a, tags: { name: "wallets" } });
  check(wallets, { "wallets 200": (r) => r.status === 200 });
  const activity = http.get(`${API}/activity/?page_size=10`, { ...a, tags: { name: "activity" } });
  check(activity, { "activity 200": (r) => r.status === 200 });
  const markets = http.get(`${API}/markets/`, { tags: { name: "markets" } });
  check(markets, { "markets 200": (r) => r.status === 200 });
  sleep(1 + Math.random() * 2); // think time
}
