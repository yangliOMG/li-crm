import { test, expect } from "./fixtures";

test("小龙娘在欢迎、思考、整理和草稿核对之间切换，新对话回到欢迎", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto("/assistant");
  const portrait = page.getByRole("img", { name: /^小龙娘/ });
  const snapshot = async (name: string) => {
    if (!process.env.CRM_SCREENSHOTS) return;
    await portrait.evaluate(async (el) => {
      const entrance = el.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations === 1);
      await Promise.all(entrance.map((animation) => animation.finished));
    });
    await page.screenshot({ caret: "initial", path: info.outputPath(name + ".png") });
  };
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("你好，我是小龙娘");
  await expect(portrait).toHaveAccessibleName("小龙娘，等你输入");
  await expect(portrait).toBeInViewport({ ratio: 1 });
  await expect.poll(() => portrait.evaluate((el) => el.getAnimations({ subtree: true })
    .filter((a) => a.playState === "running").length)).toBeGreaterThan(1);
  const source = await portrait.locator("image").first().getAttribute("href");
  expect(new URL(source!, page.url()).origin).toBe(new URL(page.url()).origin);
  await page.evaluate(async (url) => {
    const image = new Image();
    image.src = url!;
    await image.decode();
  }, source);

  let resume!: () => void;
  const hold = new Promise<void>((resolve) => { resume = resolve; });
  await page.route("**/api/assistant", async (route) => {
    await hold;
    await route.continue();
  }, { times: 1 });
  const input = page.getByRole("textbox", { name: "输入消息" });
  await page.getByRole("button", { name: /新增陌拜记录/ }).click();
  await input.press("Enter");
  try {
    await expect(portrait).toHaveAccessibleName("小龙娘，正在思考");
    await expect(heading).toHaveText("小龙娘");
    await expect(page.getByRole("log").getByRole("img", { name: /^小龙娘/ })).toBeVisible();
    expect((await portrait.boundingBox())!.height).toBeGreaterThan(160);
    await snapshot("thinking");
    await expect(portrait).toHaveAccessibleName("小龙娘，正在整理信息");
    await expect(portrait).toBeInViewport({ ratio: 1 });
    await snapshot("working");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(portrait).toBeInViewport({ ratio: 1 });
    expect((await portrait.boundingBox())!.height).toBeGreaterThan(160);
    await snapshot("working-mobile");
  } finally {
    resume();
  }
  await expect(portrait).toHaveAccessibleName("小龙娘，草稿待核对");
  await expect(page.getByRole("log").getByText("未保存")).toBeVisible();
  for (const value of ["星河咖啡", "陈店长", "比较有意向"]) {
    await expect(page.getByRole("log").getByText(value, { exact: true })).toBeVisible();
  }
  await snapshot("ready-mobile");
  await input.fill("今天天气怎么样");
  await input.press("Enter");
  await expect(portrait).toHaveAccessibleName("小龙娘，暂不支持这项任务");
  await page.getByRole("button", { name: "新对话" }).click();
  await expect(heading).toHaveText("你好，我是小龙娘");
  await expect(portrait).toHaveAccessibleName("小龙娘，等你输入");
  await page.getByRole("button", { name: /新增订单/ }).click();
  await input.press("Enter");
  await expect(portrait).toHaveAccessibleName("小龙娘，草稿待核对");
  for (const value of ["青柠书店", "2 件", "¥3,200.00", "¥800.00"]) {
    await expect(page.getByRole("log").getByText(value, { exact: true })).toBeVisible();
  }
});

test("小屏长消息等待回复时，角色完整可见，新对话取消未完成的动画", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/assistant");
  const portrait = page.getByRole("img", { name: /^小龙娘/ });
  const input = page.getByRole("textbox", { name: "输入消息" });
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => { resume = resolve; });
  await page.route("**/api/assistant", async (route) => {
    await hold;
    await route.fulfill({ json: { intent: "unsupported" } });
  }, { times: 1 });
  try {
    await input.fill("今天拜访了".repeat(400));
    await input.press("Enter");
    await expect(portrait).toHaveAccessibleName("小龙娘，正在整理信息");
    await expect(portrait).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "新对话" }).click();
  } finally {
    resume();
  }
  await expect(portrait).toHaveAccessibleName("小龙娘，等你输入");
  await expect(page.getByRole("log")).toHaveCount(0);
  await expect(input).toHaveValue("");
});

test("减少动态效果时角色为静态图，小屏和横屏仍可看到角色与输入框", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/assistant");
  const portrait = page.getByRole("img", { name: /^小龙娘/ });
  await expect(portrait).toBeVisible();
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [850, 640], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await expect(portrait).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "语音输入" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "发送", exact: true })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  expect(await portrait.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});
