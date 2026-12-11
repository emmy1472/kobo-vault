"""Minimal Paystack client - TEST MODE ONLY.

A live secret key is ignored: this project is a portfolio demo and must never take real money.
"""

import hashlib
import hmac
import json
import urllib.error
import urllib.request

from django.conf import settings

API = "https://api.paystack.co"


class PaystackError(Exception):
    pass


def secret_key() -> str:
    key = settings.PAYSTACK_SECRET_KEY
    return key if key.startswith("sk_test_") else ""


def enabled() -> bool:
    return bool(secret_key())


def _call(method: str, path: str, body: dict | None = None) -> dict:
    if not enabled():
        raise PaystackError("Paystack test mode is not configured.")
    req = urllib.request.Request(
        API + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {secret_key()}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            payload = json.loads(res.read())
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get("message", "")
        except Exception:  # noqa: BLE001
            msg = ""
        raise PaystackError(msg or f"Paystack returned {e.code}") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise PaystackError("Couldn't reach Paystack. Try again.") from e
    if not payload.get("status"):
        raise PaystackError(payload.get("message", "Paystack request failed"))
    return payload["data"]


def initialize(*, email: str, amount_kobo: int, reference: str, callback_url: str) -> dict:
    return _call("POST", "/transaction/initialize", {
        "email": email, "amount": amount_kobo, "reference": reference,
        "callback_url": callback_url, "currency": "NGN", "channels": ["card", "bank", "ussd", "bank_transfer"],
    })


def verify(reference: str) -> dict:
    return _call("GET", f"/transaction/verify/{reference}")


def valid_signature(raw_body: bytes, signature: str) -> bool:
    if not enabled() or not signature:
        return False
    expected = hmac.new(secret_key().encode(), raw_body, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected, signature)
