import { defineConfig } from "@playwright/test";

const nodeProcess = globalThis["process"] as
  | { env?: Record<string, string | undefined> }
  | undefined;
const nodeEnv = nodeProcess?.["env"] ?? {};
const chromiumExecutablePath = nodeEnv["CHROMIUM_EXECUTABLE_PATH"];

// Self-contained config for layout-only E2E tests (no live socket backend
// required). The dev server compiles the recording harness flag for its tests.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  reporter: "line",
  use: {
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: chromiumExecutablePath
      ? { executablePath: chromiumExecutablePath }
      : undefined,
  },
  webServer: {
    command: "VITE_RECORDING_E2E=true ./node_modules/.bin/vite --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    // The recording suite needs VITE_RECORDING_E2E compiled into the client;
    // reusing an arbitrary development server could silently omit that flag.
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
