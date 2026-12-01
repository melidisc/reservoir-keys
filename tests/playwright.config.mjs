import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  reporter: "line",
  use: { headless: true, channel: "chrome" }, // use the installed Google Chrome, no browser download
});
