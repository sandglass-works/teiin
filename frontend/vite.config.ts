import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

/**
 * 待受ポートと API の向き先は、リポジトリの頂点の .env から読む（worktree ごとに scripts/worktree/env-init.sh が書く）。
 * 決めたポートが埋まっていたら、別のポートへずらさずに止まる（ずれると別の worktree の API を叩いてしまう）。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  const webPort = Number(env["WEB_PORT"] ?? 5173);
  const apiPort = Number(env["SERVER_PORT"] ?? 8080);
  const address = env["SERVER_ADDRESS"] || "127.0.0.1";
  const apiHost = address === "0.0.0.0" ? "127.0.0.1" : address === "::" ? "::1" : address;
  const proxyHost = apiHost.includes(":") ? `[${apiHost}]` : apiHost;
  return {
    envDir: "..",
    cacheDir: mode === "e2e" ? "node_modules/.vite-e2e" : undefined,
    plugins: [react(), tailwindcss()],
    server: {
      port: webPort,
      strictPort: true,
      proxy: { "/api": `http://${proxyHost}:${apiPort}` },
    },
    test: {
      // e2e/ は Playwright が回す（`pnpm e2e`）。
      include: ["src/**/*.test.{ts,tsx}"],
      environment: "jsdom",
      env: { TZ: "UTC" },
    },
  };
});
