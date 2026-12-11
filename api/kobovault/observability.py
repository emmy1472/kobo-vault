"""Sentry error tracking, switched on only when SENTRY_DSN is set.

A banking API handles PINs, passwords, BVN/NIN and tokens, so every event is scrubbed before it
leaves the server: sensitive keys are masked wherever they appear (request body, query string,
headers, local variables in the stack trace, breadcrumbs).
"""

import os
import re

SENSITIVE = re.compile(
    r"pin|password|passwd|secret|token|authorization|cookie|bvn|nin\b|nin$|api[_-]?key|signature|dsn",
    re.IGNORECASE,
)
MASK = "[scrubbed]"


def scrub(value):
    if isinstance(value, dict):
        return {k: (MASK if isinstance(k, str) and SENSITIVE.search(k) else scrub(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [scrub(v) for v in value]
    if isinstance(value, str) and "=" in value and "&" in value:  # query strings / form bodies
        parts = []
        for pair in value.split("&"):
            k, _, v = pair.partition("=")
            parts.append(f"{k}={MASK}" if SENSITIVE.search(k) else pair)
        return "&".join(parts)
    return value


def before_send(event, hint=None):
    request = event.get("request")
    if request:
        for key in ("data", "headers", "cookies", "query_string", "env"):
            if key in request:
                request[key] = scrub(request[key])
    for exc in (event.get("exception") or {}).get("values", []):
        for frame in (exc.get("stacktrace") or {}).get("frames", []):
            if "vars" in frame:
                frame["vars"] = scrub(frame["vars"])
    for crumb in (event.get("breadcrumbs") or {}).get("values", []):
        if "data" in crumb:
            crumb["data"] = scrub(crumb["data"])
    if "extra" in event:
        event["extra"] = scrub(event["extra"])
    return event


def init_sentry():
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=dsn,
        integrations=[DjangoIntegration()],
        environment=os.getenv("SENTRY_ENVIRONMENT") or os.getenv("VERCEL_ENV") or "development",
        release=os.getenv("VERCEL_GIT_COMMIT_SHA") or None,
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.2")),
        send_default_pii=False,      # no IPs, cookies or user emails attached automatically
        max_request_body_size="small",
        before_send=before_send,
        before_send_transaction=before_send,
    )
    return True
