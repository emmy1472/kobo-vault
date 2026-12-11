import { useState } from "react";
import { Platform, useInstall } from "../lib/pwa";
import Icon from "./Icon";
import { Modal, Notice, SheetHead } from "./ui";

const STEPS: Record<Platform, { title: string; steps: string[]; note?: string }> = {
  "ios-safari": { title: "Install on iPhone", steps: ["Tap the Share button at the bottom of Safari (the square with an arrow).", "Scroll down and tap Add to Home Screen.", "Tap Add. Kobo Vault appears on your home screen."] },
  "ios-other": { title: "Install on iPhone", steps: ["Tap the Share button in the address bar.", "Tap Add to Home Screen. If you don't see it, open this page in Safari instead.", "Tap Add."] },
  android: { title: "Install on Android", steps: ["Tap the ⋮ menu at the top right of Chrome.", "Tap Install app (or Add to Home screen).", "Tap Install. Kobo Vault appears with your other apps."], note: "Samsung Internet: tap ≡ then Add page to, then Home screen." },
  "in-app": { title: "Open in your browser first", steps: ["You're inside another app's built-in browser, which can't install apps.", "Tap ⋯ or ⋮ and choose Open in browser (Chrome on Android, Safari on iPhone).", "Then tap Install Kobo Vault again."] },
  desktop: { title: "Install on your computer", steps: ["In Chrome or Edge, click the install icon at the right end of the address bar.", "Click Install."] },
};

/** A visible "Install app" entry: one tap where the browser allows it, clear steps everywhere else. */
export default function InstallPrompt({ variant = "row" }: { variant?: "row" | "button" }) {
  const { state, platform, install, dismissed, dismiss } = useInstall();
  const [open, setOpen] = useState(false);
  if (state === "installed" || state === "unavailable") return null;
  if (variant === "row" && dismissed) return null;

  const go = async () => { if (state === "prompt") await install(); else setOpen(true); };
  const help = STEPS[platform];

  return (
    <>
      {variant === "button" ? (
        <button type="button" className="btn block" onClick={go}><Icon name="install" size={18} />Install the Kobo Vault app</button>
      ) : (
        <div className="prompt-row">
          <span className="kind-icon" style={{ width: 36, height: 36 }}><Icon name="install" size={18} /></span>
          <button type="button" className="grow" onClick={go} style={{ background: "none", border: 0, padding: 0, textAlign: "left" }}>
            <b>Install the app</b><span>Open Kobo Vault from your home screen, full screen.</span>
          </button>
          <button type="button" className="btn sm" onClick={go}>Install</button>
          <button type="button" className="btn ghost icon sm" onClick={dismiss} aria-label="Hide install suggestion"><Icon name="x" size={16} /></button>
        </div>
      )}
      {open && (
        <Modal label={help.title} onClose={() => setOpen(false)}>
          <SheetHead title={help.title} onClose={() => setOpen(false)} />
          <ol className="steps">{help.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {help.note && <Notice>{help.note}</Notice>}
          <button type="button" className="btn primary lg block" onClick={() => setOpen(false)}>Got it</button>
        </Modal>
      )}
    </>
  );
}
