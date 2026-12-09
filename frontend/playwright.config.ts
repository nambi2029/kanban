import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const backendDir = path.resolve(__dirname, "../backend");
const e2eDb = path.join(backendDir, ".e2e-kanban.db");

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 1600, height: 900 },
    trace: "on-first-retry",
  },
  webServer: [
    {
      command: `${path.join(backendDir, ".venv/bin/python")} -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: backendDir,
      url: "http://127.0.0.1:8000/api/board",
      reuseExistingServer: false,
      env: {
        ...process.env,
        KANBAN_TESTING: "1",
        KANBAN_DB: e2eDb,
      },
    },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3000",
      url: "http://127.0.0.1:3000",
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
