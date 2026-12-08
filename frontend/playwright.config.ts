import { defineConfig } from "@playwright/test";
import { loadEnv } from "vite";
import { mobile } from "./e2e/mobile.ts";

const isolated = process.env["TEIIN_E2E_ISOLATED"] === "1";
const webPort = isolated ? "15173" : (loadEnv("development", "..", "")["WEB_PORT"] ?? "5173");
const baseURL = `http://${isolated ? "127.0.0.1" : "localhost"}:${webPort}`;
const serverOptions = {
  timeout: 180_000,
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: 10_000 },
};

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: { baseURL, browserName: "chromium", ...mobile },
  webServer: isolated
    ? [
        {
          ...serverOptions,
          command: "bash scripts/gradle.sh bootTestRun --no-daemon --console=plain",
          cwd: "..",
          env: { SERVER_ADDRESS: "127.0.0.1", SERVER_PORT: "18080" },
          url: "http://127.0.0.1:18080/actuator/health",
          reuseExistingServer: false,
        },
        {
          ...serverOptions,
          command: "pnpm exec vite --host 127.0.0.1 --mode e2e",
          env: { WEB_PORT: webPort, SERVER_ADDRESS: "127.0.0.1", SERVER_PORT: "18080" },
          url: `${baseURL}/api/openapi.json`,
          reuseExistingServer: false,
        },
      ]
    : {
        ...serverOptions,
        command: "pnpm dev",
        cwd: "..",
        url: `${baseURL}/api/openapi.json`,
        reuseExistingServer: true,
      },
});
