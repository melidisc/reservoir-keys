import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  reporter: "line",
  use: { headless: true, channel: "chrome", actionTimeout: 5000 }, expect: { timeout: 3000 }, // use the installed Google Chrome, no browser download
});
