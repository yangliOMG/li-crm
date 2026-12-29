import { test, expect } from "./fixtures";

test("详情即使没有定位也显示手工填写的地址，电话可拨打", async ({ page, create }) => {
  const visit = await create({ address: "明月路 101 号", contactPhone: "010-12345678" });
  await page.goto("/visits/" + visit.id);
  await expect(page.getByText("明月路 101 号")).toBeVisible();
  await expect(page.getByRole("link", { name: "010-12345678" })).toHaveAttribute("href", "tel:010-12345678");
});

test("输入关键词和多选意愿后，从详情返回保留条件，空结果能一键复位", async ({ page, create, prefix }) => {
  const visit = await create({ intentLevel: 5 });
  await create({ shopName: "理发店", intentLevel: 2 });
  await page.goto("/visits");
  const search = page.getByRole("searchbox");
  await search.fill(prefix);
  await page.getByRole("button", { name: /比较有意向/ }).click();
  await page.getByRole("button", { name: /明确接受/ }).click();
  await expect(page.getByText(prefix + "理发店")).toHaveCount(0);
  await page.getByText(visit.shopName, { exact: true }).first().click();
  await page.getByRole("link", { name: "返回列表" }).click();
  await expect(search).toHaveValue(prefix);
  await expect(page.getByRole("button", { name: /明确接受/ })).toHaveAttribute("aria-pressed", "true");
  await search.fill(prefix + "不存在");
  await expect(page.getByText("没有匹配的拜访记录")).toBeVisible();
  await page.getByRole("button", { name: "清空筛选" }).first().click();
  await expect(search).toHaveValue("");
  await expect(page.getByText(prefix + "理发店")).toBeVisible();
});

test("移动端无地图时能录入坐标、编辑和删除，超长内容不会撑宽页面", async ({ page, prefix }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/visits");
  await page.getByRole("link", { name: "新增陌拜" }).click();
  const name = prefix + "LONG".repeat(24);
  await page.getByLabel("店名", { exact: false }).first().fill(name);
  await page.getByLabel("详细地址").fill("南山街 9 号");
  await page.getByLabel("纬度").fill("22.547");
  await page.getByLabel("经度").fill("114.054");
  await page.getByRole("radio", { name: /比较有意向/ }).check();
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  await page.getByText(name, { exact: true }).first().click();
  await expect(page.getByText(/22.547000, 114.054000/)).toBeVisible();
  await expect(page.getByText("南山街 9 号")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("link", { name: "编辑", exact: true }).click();
  await page.getByLabel("联系人", { exact: true }).fill("陈女士");
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByText("陈女士")).toBeVisible();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "取消" }).click();
  await expect(page.getByText("陈女士")).toBeVisible();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "确认删除" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
});

test("列表有数据时点击地图可切换，地图不可用时能返回列表继续操作", async ({ page, prefix, create }) => {
  const visit = await create({ latitude: 31.25, longitude: 121.48 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/visits?q=" + encodeURIComponent(prefix));
  await expect(page.getByText(visit.shopName, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "地图", exact: true }).click();
  await expect(page.getByText(/地图暂不可用/).first()).toBeVisible();
  await page.getByRole("button", { name: "列表", exact: true }).click();
  await expect(page.getByText(visit.shopName, { exact: true }).first()).toBeVisible();
});

test("照片累计超过 12 张时在提交之前给出提示", async ({ page }) => {
  await page.goto("/visits/new");
  const file = { name: "sample.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=", "base64") };
  const input = page.locator('input[type="file"][multiple]');
  await input.setInputFiles(Array(13).fill(file));
  await expect(page.getByRole("alert").filter({ hasText: /12 张/ })).toBeVisible();
});

test("详情打开后记录发生变化，删除前要先查看最新内容", async ({ page, request, create }) => {
  const visit = await create({ notes: "旧备注" });
  await page.goto("/visits/" + visit.id);
  await expect(page.getByText("旧备注")).toBeVisible();
  const url = "/api/visits/" + visit.id;
  expect((await request.patch(url, { data: { notes: "新的跟进情况" } })).ok()).toBe(true);
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page.getByRole("button", { name: "确认删除" }).click();
  await expect(page.getByRole("dialog")).toContainText("记录已被更新");
  expect((await request.get(url)).status()).toBe(200);
  await page.getByRole("button", { name: "查看最新记录" }).click();
  await expect(page.getByText("新的跟进情况")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
