import { test, expect } from "./fixtures";

if (process.env.CRM_TEST_NO_VOICE_KEY) {
  test("只有语音密钥缺失时阻止录音并提示配置，文字仍可生成草稿", async ({ page, request }) => {
    await page.goto("/assistant");
    await expect(page.getByText(/尚未配置 MiniMax 语音密钥/)).toBeVisible();
    await expect(page.getByRole("button", { name: "语音输入", exact: true })).toBeDisabled();
    const response = await request.post("/api/assistant/speech", {
      data: Buffer.alloc(32000, 8), headers: { "Content-Type": "application/octet-stream" },
    });
    expect(response.status()).toBe(503);
    expect(await response.text()).toContain("MiniMax");
    const box = page.getByRole("textbox", { name: "输入消息" });
    await box.fill("新增陌拜记录");
    await box.press("Enter");
    await expect(page.getByRole("button", { name: "核对陌拜记录" })).toBeVisible();
  });
}

test("麦克风权限被拒时保留已有文字，仍能通过键盘发送", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => { throw new DOMException("denied", "NotAllowedError"); },
    });
  });
  await page.goto("/assistant");
  const box = page.getByRole("textbox", { name: "输入消息" });
  await box.fill("帮我登记一次陌拜");
  await page.getByRole("button", { name: "语音输入", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("麦克风");
  await expect(box).toHaveValue("帮我登记一次陌拜");
  await box.press("Enter");
  await expect(page.getByRole("button", { name: "核对陌拜记录" })).toBeVisible();
});

const fixture = process.env.CRM_VOICE_FIXTURE;
if (fixture) {
  test.use({
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + fixture] },
  });
  test.describe("录音与在线转写接口", () => {
    test("语音停录后生成可修改文字，只有主动发送才会识别订单", async ({ page }, info) => {
      const direct: string[] = [];
      page.on("request", (req) => {
        const url = new URL(req.url());
        if (url.port === "3178" || ["api.minimax.cn", "zkee.ai"].includes(url.hostname)) direct.push(url.hostname);
      });
      await page.goto("/assistant");
      await expect(page.getByText(/MiniMax/)).toBeVisible();
      expect(await page.content()).not.toContain("crm-voice-test");
      const portrait = page.getByRole("img", { name: /^GPT 娘/ });
      const box = page.getByRole("textbox", { name: "输入消息" });
      await page.getByRole("button", { name: "语音输入", exact: true }).click();
      await expect(page.getByRole("button", { name: "停止录音" })).toBeVisible();
      await expect(portrait).toHaveAccessibleName("GPT 娘，正在倾听");
      await expect(page.getByText("00:05", { exact: true })).toBeVisible({ timeout: 9000 });
      if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("listening.png") });
      let resume!: () => void;
      const hold = new Promise<void>((resolve) => { resume = resolve; });
      await page.route("**/api/assistant/speech", async (route) => {
        await hold;
        await route.continue();
      }, { times: 1 });
      try {
        await page.getByRole("button", { name: "停止录音" }).click();
        await expect(portrait).toHaveAccessibleName("GPT 娘，正在转写语音");
        if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("transcribing.png") });
      } finally {
        resume();
      }
      await expect(box).toHaveValue(/订单/, { timeout: 18000 });
      await expect(portrait).toHaveAccessibleName("GPT 娘，等你输入");
      await expect(page.getByRole("button", { name: "核对订单" })).toHaveCount(0);
      await box.fill((await box.inputValue()).replace("青柠茶社", "青柠书店"));
      await page.getByRole("button", { name: "发送", exact: true }).click();
      await expect(page.getByRole("button", { name: "核对订单" })).toBeVisible();
      await expect(page.getByRole("log").getByText("青柠书店", { exact: true })).toBeVisible();
      expect(direct).toEqual([]);
    });
    test("取消录音立刻释放麦克风并保留原文", async ({ page }) => {
      await page.addInitScript(() => {
        const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await original(constraints);
          Object.assign(window, { voiceTrack: stream.getTracks()[0] });
          return stream;
        };
      });
      await page.goto("/assistant");
      const box = page.getByRole("textbox", { name: "输入消息" });
      await box.fill("今天去了");
      await page.getByRole("button", { name: "语音输入", exact: true }).click();
      await page.getByRole("button", { name: "取消录音" }).click();
      await expect(box).toHaveValue("今天去了");
      await expect(page.getByRole("img", { name: "GPT 娘，等你输入" })).toBeVisible();
      expect(await page.evaluate(() => (window as Window & { voiceTrack?: MediaStreamTrack }).voiceTrack?.readyState)).toBe("ended");
    });
  });
}
