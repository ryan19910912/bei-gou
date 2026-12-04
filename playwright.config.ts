import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  use: {
    ...devices["iPhone 13"],
    browserName: "chromium",
    channel: process.env.PW_CHANNEL || undefined,
    baseURL: "http://localhost:4173",
  },
  webServer: {
    command: "npm run preview -- --host localhost --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
