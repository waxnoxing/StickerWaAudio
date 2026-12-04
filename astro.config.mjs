// @ts-check
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

const site = process.env.STUDIO_ORIGIN ? new URL(process.env.STUDIO_ORIGIN) : null;

export default defineConfig({
  security: {
    allowedDomains: [
      { hostname: "localhost" },
      { hostname: "127.0.0.1" },
      ...(site ? [{ protocol: site.protocol.slice(0, -1), hostname: site.hostname, port: site.port }] : []),
    ],
  },
  adapter: node({ mode: "standalone", bodySizeLimit: 32 * 1024 * 1024 }),
  integrations: [react()],
  vite: {
    server: { watch: { ignored: ["**/.wa-sessions/**"] } },
    plugins: [tailwindcss()],
    ssr: {
      external: [
        "wa-sound-sticker",
        "@whiskeysockets/baileys",
        "qrcode",
        "sharp",
      ],
    },
  },
});
