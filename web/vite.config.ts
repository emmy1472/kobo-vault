import { sentryVitePlugin } from "@sentry/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Source maps go to Sentry (so errors show real TypeScript lines) only when a Sentry auth token
// is present at build time. They are deleted from dist afterwards, so they're never served publicly.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT);

export default defineConfig({
  plugins: [
    react(),
    // Installable web app: manifest, icons and a service worker that precaches the app shell only.
    // The API lives on another origin and is never cached, so balances are always live.
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.ico", "favicon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        id: "/",
        name: "Kobo Vault",
        short_name: "Kobo Vault",
        description: "Naira accounts and crypto wallets on a double-entry ledger. Portfolio demo: no real money.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f7f6f2",
        theme_color: "#f7f6f2",
        categories: ["finance"],
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "Send money", url: "/send", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
          { name: "Crypto", url: "/crypto", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
          { name: "Activity", url: "/activity", icons: [{ src: "pwa-192x192.png", sizes: "192x192" }] },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        // Only Latin subsets of the fonts are needed offline.
        globIgnores: ["og.png", "**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
    uploadSourceMaps &&
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        release: { name: process.env.VITE_SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA },
        sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] },
        telemetry: false,
      }),
  ],
  build: {
    sourcemap: uploadSourceMaps ? "hidden" : false,
    // Fonts stay real files: the CSP allows font-src 'self' only, never data: URLs.
    assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
});
