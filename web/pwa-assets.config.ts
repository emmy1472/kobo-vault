import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Generates the PNG/ICO icons (any, maskable, apple-touch) from public/logo.svg.
export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: "#15171a" } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: "#15171a" } },
  },
  images: ["public/logo.svg"],
});
