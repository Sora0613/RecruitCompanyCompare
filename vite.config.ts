/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/** 開発サーバーは React Refresh のインラインスクリプトを使うため、CSP は本番ビルドにだけ効かせる */
const devWithoutCsp = (): Plugin => ({
  name: "dev-without-csp",
  apply: "serve",
  transformIndexHtml: (html) => html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, ""),
});

export default defineConfig({
  // GitHub Pages のリポジトリ名配下で配信するため相対パスにする
  base: "./",
  plugins: [
    react(),
    devWithoutCsp(),
    VitePWA({
      registerType: "autoUpdate",
      // CSP（script-src 'self'）に合わせ、登録スクリプトをインラインにしない
      injectRegister: "script",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "就活チェッカー",
        short_name: "就活チェッカー",
        lang: "ja",
        theme_color: "#1f5c6e",
        background_color: "#f5f5f3",
        display: "standalone",
        start_url: "./",
        scope: "./",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png}"],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith("/data/companies.json"),
            handler: "NetworkFirst",
            options: { cacheName: "companies-data", networkTimeoutSeconds: 5 },
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
  },
});
