import { useRegisterSW } from "virtual:pwa-register/react";

/** A new deploy is waiting in the service worker: let the user reload into it (never mid-transfer by surprise). */
export default function UpdateBar() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000); },
  });
  if (!needRefresh) return null;
  return (
    <div className="update-bar" role="status">
      A new version is ready.
      <button className="btn sm ghost" onClick={() => setNeedRefresh(false)}>Later</button>
      <button className="btn sm" onClick={() => updateServiceWorker(true)}>Reload</button>
    </div>
  );
}

