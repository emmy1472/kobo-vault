// Concurrency attack on the ledger. Two races, fired as truly parallel requests:
//
//  1. Double spend: a customer with ₦10,000 fires 20 transfers of ₦1,000 at the same instant.
//     Exactly 10 must succeed, 10 must be refused (422), and the balance must end at exactly ₦0.
//  2. Retry storm: the same transfer (same idempotency key) sent 8 times at once, like a flaky
//     network retrying. Money must move once, and every response must be the same receipt.
//
// Run: k6 run loadtest/double-spend.js   (or -e BASE_URL=https://kobo-vault-api.vercel.app)
import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";
import { abort, API, auth, nairaBalance, newCustomer, post } from "./lib.js";

const PIN = "2580";
const FUNDS = 10000, EACH = 1000, ATTEMPTS = 20;
const accepted = new Counter("transfers_accepted");
const refused = new Counter("transfers_refused");
const checked = new Counter("invariants_checked");
const INVARIANTS = 9;  // a run that checks fewer than this (e.g. crashed early) must fail, not pass vacuously

export const options = {
  iterations: 1,
  vus: 1,
  batch: ATTEMPTS,
  batchPerHost: ATTEMPTS,
  thresholds: { checks: ["rate==1"], invariants_checked: [`count>=${INVARIANTS}`] },  // all checked, all held
};

function verify(invariants) {
  checked.add(Object.keys(invariants).length);
  return check(null, invariants);
}

function fund(token, amount) {
  const r = post("/deposits/", { amount: String(amount), method: "demo" }, token);
  if (r.status >= 300) abort(`demo deposit -> ${r.status} ${r.body}`);
}

function transfer(token, to, amount, key) {
  return ["POST", `${API}/transfers/`, JSON.stringify({ account_number: to, amount: String(amount), pin: PIN,
    narration: "k6 race", idempotency_key: key }), auth(token)];
}

export default function () {
  // --- Race 1: double spend -------------------------------------------------------------
  const sender = newCustomer("sender", PIN);
  const receiver = newCustomer("receiver");
  fund(sender.token, FUNDS);

  const run = `${Date.now()}`;
  const responses = http.batch(
    Array.from({ length: ATTEMPTS }, (_, i) => transfer(sender.token, receiver.accountNumber, EACH, `race-${run}-${i}`)),
  );
  const ok = responses.filter((r) => r.status === 201).length;
  const no = responses.filter((r) => r.status === 422).length;
  accepted.add(ok);
  refused.add(no);
  const other = responses.filter((r) => r.status !== 201 && r.status !== 422).map((r) => `${r.status} ${r.body}`);

  verify({
    [`exactly ${FUNDS / EACH} of ${ATTEMPTS} transfers accepted (got ${ok})`]: () => ok === FUNDS / EACH,
    [`the rest refused for insufficient funds (got ${no})`]: () => no === ATTEMPTS - FUNDS / EACH,
    [`no errors or other statuses (${other.slice(0, 2).join(" | ")})`]: () => other.length === 0,
  });
  const senderLeft = nairaBalance(sender.token);
  const receiverGot = nairaBalance(receiver.token);
  verify({
    [`sender ends at exactly ₦0 (got ₦${senderLeft})`]: () => senderLeft === 0,
    [`receiver got exactly ₦${FUNDS} (got ₦${receiverGot})`]: () => receiverGot === FUNDS,
  });

  // --- Race 2: the same request retried 8 times at once ----------------------------------
  const payer = newCustomer("retry", PIN);
  const payee = newCustomer("retry-payee");
  fund(payer.token, 5000);
  const key = `retry-${run}`;
  const retries = http.batch(Array.from({ length: 8 }, () => transfer(payer.token, payee.accountNumber, 2000, key)));
  const refs = new Set(retries.filter((r) => r.status === 201).map((r) => r.json("reference")));
  verify({
    [`every retry answered with a receipt (${retries.map((r) => r.status).join(",")})`]: () => retries.every((r) => r.status === 201),
    [`one single transfer behind all retries (refs: ${[...refs].join(",")})`]: () => refs.size === 1,
    "payer debited once: ₦3,000 left": () => nairaBalance(payer.token) === 3000,
    "payee credited once: ₦2,000": () => nairaBalance(payee.token) === 2000,
  });
}
