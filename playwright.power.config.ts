import { defineConfig } from "@playwright/test";

const nodeProcess = globalThis["process"] as
  | { env?: Record<string, string | undefined> }
  | undefined;
const nodeEnv = nodeProcess?.["env"] ?? {};
const chromiumExecutablePath = nodeEnv["CHROMIUM_EXECUTABLE_PATH"];

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  reporter: "line",
  use: {
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : undefined,
  },
  webServer: { command: "VITE_POWER_E2E=true ./node_modules/.bin/vite --host 127.0.0.1 --port 4175 --strictPort", url: "http://127.0.0.1:4175", reuseExistingServer: false, timeout: 30_000 },
});
