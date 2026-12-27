import { test, expect } from "./fixtures";

test("今日和近七天按自然日统计，点击概览可定位相应拜访", async ({ page, create }) => {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const midnight = new Date(today + "T00:00:00+08:00").getTime();
  const previous = await create({ shopName: "昨日", visitedAt: new Date(midnight - 1).toISOString() });
  const current = await create({ shopName: "今日", visitedAt: new Date(midnight).toISOString(), intentLevel: 4 });
  const week = await create({ shopName: "六天前", visitedAt: new Date(midnight - 6 * 86400000).toISOString() });
  const old = await create({ shopName: "七天前", visitedAt: new Date(midnight - 7 * 86400000).toISOString() });
  await page.goto("/");
  const todayFilter = page.getByRole("button", { name: /今日拜访/ });
  await expect(todayFilter).toContainText("1");
  await todayFilter.click();
  await expect(page.getByText(previous.shopName)).toHaveCount(0);
  await expect(page.getByText(current.shopName)).toBeVisible();
  const weekFilter = page.getByRole("button", { name: /近 7 天/ }).first();
  await expect(weekFilter).toContainText("3");
  await weekFilter.click();
  await expect(page.getByText(week.shopName)).toBeVisible();
  await expect(page.getByText(old.shopName)).toHaveCount(0);
  await page.getByRole("button", { name: /高意向/ }).click();
  await expect(page.getByText(previous.shopName)).toHaveCount(0);
  await expect(page.getByText(current.shopName)).toBeVisible();
});

test("输入新关键词时慢查询和过时的分页不会覆盖新结果", async ({ page, create, prefix }) => {
  const last = await create({ shopName: "理发店" });
  const first = await create({ shopName: "书店" });
  await page.goto("/?page=9");
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("q") === first.shopName) {
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
    await route.continue();
  });
  const search = page.getByRole("searchbox");
  await search.fill(prefix + "书店");
  await page.waitForTimeout(400);
  await search.fill(last.shopName);
  await expect(page.getByText(first.shopName)).toHaveCount(0);
  await page.waitForTimeout(1100);
  await expect(page.getByText(last.shopName)).toBeVisible();
  await expect(search).toHaveValue(last.shopName);
  expect(new URL(page.url()).searchParams.get("page")).toBeNull();
});
