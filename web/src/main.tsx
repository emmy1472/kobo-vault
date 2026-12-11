import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./lib/pwa";
import App from "./App";
import { ToastProvider } from "./components/ui";
import UpdateBar from "./components/UpdateBar";
import { ErrorBoundary, initSentry } from "./lib/sentry";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles.css";

initSentry();

function Crashed() {
  return (
    <div className="crash">
      <h1>Something went wrong</h1>
      <p className="muted">The error has been reported. Your money is safe: nothing moves without your PIN.</p>
      <button className="btn primary" onClick={() => location.assign("/")}>Back to home</button>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary fallback={<Crashed />}>
      <BrowserRouter>
        <ToastProvider><App /><UpdateBar /></ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
