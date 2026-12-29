import { test, expect } from "./fixtures";

test("窄屏与桌面都能查看完整工具栏、记录和统计", async ({ page, create }, info) => {
  await create({ shopName: "星野咖啡", address: "杭州市西湖区文三路 88 号", category: "咖啡馆",
    latitude: 30.26, longitude: 120.12, intentLevel: 4, contactName: "林女士" });
  await page.goto("/visits");
  await expect(page.getByText(/星野咖啡/)).toBeVisible();
  await expect(page.getByText("地图暂不可用")).toBeVisible();
  for (const width of [1280, 1024, 961, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 880 });
    await expect(page.getByRole("button", { name: /比较有意向/ })).toBeInViewport();
    await expect(page.getByRole("searchbox")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBe(width);
    if (process.env.CRM_SCREENSHOTS) {
      await page.screenshot({ caret: "initial", path: info.outputPath("home-" + width + ".png"), fullPage: true });
    }
  }
});

test("手机端可以按时间排序，切换日期时保留顺序", async ({ page, create, prefix }) => {
  await create({ shopName: "新店", visitedAt: "2026-01-05T01:00:00Z" });
  await create({ shopName: "旧店", visitedAt: "2026-01-01T01:00:00Z" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/visits?q=" + encodeURIComponent(prefix));
  const first = page.getByRole("listitem").first();
  await expect(first).toContainText("新店");
  await page.getByRole("button", { name: /最新优先/ }).click();
  await expect(first).toContainText("旧店");
  await page.getByRole("button", { name: /拜访日期/ }).click();
  await page.getByLabel("开始日期").fill("2026-01-01");
  await page.getByLabel("结束日期").fill("2026-01-05");
  await page.getByRole("button", { name: "应用" }).click();
  await expect(first).toContainText("旧店");
  await expect(page.getByRole("button", { name: /最早优先/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("手机和桌面的编辑页面都能操作完整表单", async ({ page, create }, info) => {
  const visit = await create({ shopName: "西湖茶馆", address: "虎跑路 15 号", category: "茶馆",
    contactName: "方店长", contactPhone: "010-00000000", intentLevel: 4, notes: "周三回访" });
  await page.goto("/visits/" + visit.id + "/edit");
  await expect(page.getByLabel("纬度")).toBeVisible();
  for (const width of [1280, 884, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole("button", { name: "保存修改" })).toBeInViewport();
    await expect(page.getByRole("radio", { name: /比较有意向/ })).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBe(width);
    if (process.env.CRM_SCREENSHOTS) {
      await page.screenshot({ caret: "initial", path: info.outputPath("edit-" + width + ".png"), fullPage: true });
    }
  }
});
