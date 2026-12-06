import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// index.html reads %VITE_SITE_URL% for absolute link-preview URLs; same default as src/lib/env.ts.
process.env.VITE_SITE_URL ??= "http://localhost:5173";

// In dev, /api goes to the API on the box (or API_PROXY, e.g. a local API on 127.0.0.1:8788).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": { target: process.env.API_PROXY ?? "https://54-163-21-251.sslip.io", changeOrigin: true },
    },
  },
});
