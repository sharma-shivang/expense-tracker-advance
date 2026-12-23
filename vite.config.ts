import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Expense Tracker",
        short_name: "Expenses",
        description: "Modern expense tracking — UPI, budgets, bills, splits and more.",
        theme_color: "#0d1816",
        background_color: "#0d1816",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "/icons/icon-192-dark.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512-dark.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icons/icon-maskable-512-dark.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        share_target: {
          action: "/",
          method: "GET",
          params: {
            text: "text",
            title: "title",
            url: "url",
          },
        },
      },
      workbox: {
        // Never precache index.html or serve it from a navigation fallback.
        // After a deploy the cached document would point at old asset hashes
        // that no longer exist (404), so HTML always comes fresh from the
        // network while hashed JS/CSS/icons stay safely precached.
        globPatterns: ["**/*.{js,css,svg,png,ico}"],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        // Never runtime-cache /api/* responses: Workbox keys caches by URL
        // only (not by Authorization), which can serve stale or wrong-user
        // data and interfere with session-expiry handling.
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:5001",
    },
  },
});