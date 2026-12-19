import { defineConfig } from "vite";

export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  server: { port: 5173, proxy: { "/api": "http://localhost:8787" } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2020",
    rollupOptions: { input: { main: new URL("index.html", import.meta.url).pathname, stats: new URL("stats.html", import.meta.url).pathname, bagong: new URL("bagong.html", import.meta.url).pathname, frontdesk: new URL("frontdesk.html", import.meta.url).pathname, admin: new URL("admin.html", import.meta.url).pathname } },
  },
});
