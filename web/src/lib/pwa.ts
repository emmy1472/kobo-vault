import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: BIPEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as BIPEvent; notify(); });
  window.addEventListener("appinstalled", () => { deferred = null; notify(); });
}

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export type Platform = "ios-safari" | "ios-other" | "android" | "in-app" | "desktop";

/** Where we're running, so install instructions match the phone in hand. */
export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|; wv\)/i.test(ua)) return "in-app";
  if (isIOS()) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? "ios-other" : "ios-safari";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

const DISMISS = "kv.install.dismissed";

/** Install state: "prompt" (browser can install in one tap), "manual" (phone, show steps), "installed", or "unavailable". */
export function useInstall() {
  const [, force] = useState(0);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS) === "1");
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const where = platform();
  const state = isStandalone() ? "installed" : deferred ? "prompt" : where !== "desktop" ? "manual" : "unavailable";
  const install = async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null; notify();
    return outcome === "accepted";
  };
  const dismiss = () => { localStorage.setItem(DISMISS, "1"); setDismissed(true); };
  return { state, platform: where, install, dismissed, dismiss } as const;
}
