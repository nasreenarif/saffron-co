import { defineConfig, devices } from "@playwright/test";

if (process.env.SAFFRON_BROWSER_TEST !== "true")
  throw new Error(
    "Run npm run test:browser to use the isolated test server and staff account.",
  );

export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 45000,
  outputDir: "artifacts/browser",
  reporter: "list",
  use: {
    baseURL: process.env.TEST_BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "node node_modules/next/dist/bin/next dev apps/web --hostname 127.0.0.1 --port 3111",
    url: process.env.TEST_BASE_URL + "/login",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      NODE_ENV: "development",
      SAFFRON_DEMO_MODE: "true",
      SITE_URL: process.env.TEST_BASE_URL!,
      SUPABASE_URL: "",
      SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      EMAIL_TEST_RECIPIENT: "",
      AUTH_EMAIL_READY: "false",
      LAUNCH_APPROVED: "false",
    },
  },
  projects: [
    process.env.CI
      ? { name: "chromium", use: { ...devices["Desktop Chrome"] } }
      : {
          name: "edge",
          use: { ...devices["Desktop Edge"], channel: "msedge" },
        },
  ],
});
