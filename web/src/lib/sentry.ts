import * as Sentry from "@sentry/react";

const SENSITIVE = /pin|password|secret|token|authorization|cookie|bvn|nin$|api[_-]?key/i;

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SENSITIVE.test(k) ? "[scrubbed]" : scrub(v)]));
  }
  return value;
}

/** Error tracking, on only when VITE_SENTRY_DSN is set at build time. Never sends PINs, passwords or tokens. */
export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
    sendDefaultPii: false,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 0.2,
    tracePropagationTargets: [/^\/api\//, /kobo-vault-api\.vercel\.app/],
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) event.request.headers = scrub(event.request.headers) as Record<string, string>;
      }
      if (event.extra) event.extra = scrub(event.extra) as Record<string, unknown>;
      return event;
    },
    beforeBreadcrumb(crumb) {
      if (crumb.category === "ui.input") return null; // never record what was typed
      if (crumb.data) crumb.data = scrub(crumb.data) as Record<string, unknown>;
      return crumb;
    },
  });
}

export const ErrorBoundary = Sentry.ErrorBoundary;
