import { defineConfig } from "@playwright/test";

const database = process.env.TEST_DATABASE_URL;
const baseURL = "http://127.0.0.1:3177";
if (database) {
  const url = new URL(database);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !url.pathname.endsWith("_test")) {
    throw new Error("端到端测试只能使用本机以 _test 结尾的专用数据库。");
  }
}

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    timezoneId: "Asia/Shanghai",
    locale: "zh-CN",
    screenshot: "only-on-failure",
  },
  webServer: database && !process.argv.includes("tests/unit") ? [{
    command: "node tests/support/ai-server.mjs",
    url: "http://127.0.0.1:3178/health",
    reuseExistingServer: false,
  }, {
    command: `npm run db:deploy && npm run ${process.env.CRM_TEST_DEV ? "dev" : "start"} -- --hostname 127.0.0.1 --port 3177`,
    url: baseURL,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: database,
      ACCESS_PASSWORD: "",
      AI_BASE_URL: "http://127.0.0.1:3178/v1",
      AI_API_KEY: process.env.CRM_TEST_NO_KEY ? "" : "crm-contract-test",
      AI_MODEL: "gpt-6.2-sol",
      AI_API_MODE: "chat",
      AI_SPEECH_PROVIDER: "minimax",
      AI_SPEECH_MODEL: "asr-1.0",
      AI_SPEECH_BASE_URL: "http://127.0.0.1:3178/v1",
      AI_SPEECH_API_KEY: process.env.CRM_TEST_NO_VOICE_KEY || process.env.CRM_TEST_NO_KEY ? "" : "crm-voice-test",
      UPLOAD_DIR: "test-results/uploads",
      TMAP_KEY: "apply for your own key",
    },
  }] : undefined,
});
