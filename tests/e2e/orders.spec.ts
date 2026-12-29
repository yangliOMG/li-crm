import { PrismaClient } from "@prisma/client";
import { test, expect } from "./fixtures";
import { dayString, DAY_MS } from "@/lib/visit-time";

const at = (offset = 0) => dayString(new Date(Date.now() + offset * DAY_MS));
const product = (offset: number, name = "预约小程序") => ({ name, productionDate: at(offset) });
const example = () => ({
  totalAmount: "1999.99", prepaidAmount: "99.99", quantity: 2,
  products: [product(0), product(1, "商品管理")],
  salesNotes: "老客转介绍", productionNotes: "做双语版", afterSalesNotes: "电话回访",
});

test("仅明确接受需要订单，拒绝缺漏、负数、超额、多余精度和不完整排期", async ({ request, prefix }) => {
  const valid = example();
  for (const order of [
    undefined, { ...valid, totalAmount: "" }, { ...valid, totalAmount: "0", prepaidAmount: "0" },
    { ...valid, prepaidAmount: "-2" }, { ...valid, prepaidAmount: "2000" },
    { ...valid, totalAmount: "2000.011" }, { ...valid, quantity: 0, products: [] },
    { ...valid, quantity: 2.5 }, { ...valid, quantity: 1 }, { ...valid, quantity: 3 },
    { ...valid, products: [product(1), { productionDate: "2027-02-29" }] },
    { ...valid, products: [product(1), { productionDate: "" }] },
    { ...valid, deliveredAt: new Date().toISOString() },
  ]) {
    const response = await request.post("/api/visits", { data: { shopName: prefix, intentLevel: 5, order } });
    expect(response.status(), JSON.stringify(order)).toBe(400);
  }
  const wrong = await request.post("/api/visits", { data: { shopName: prefix, intentLevel: 4, order: valid } });
  expect(wrong.status()).toBe(400);
  const existing = await request.get("/api/visits", { params: { q: prefix } });
  expect((await existing.json()).total).toBe(0);
});

test("拜访转订单、修改数量及日期在同一事务中，未确认不能删除关联订单", async ({ request, create, prefix }) => {
  const visit = await create({ intentLevel: 3 });
  const url = "/api/visits/" + visit.id;
  const convert = async (order?: unknown) => request.patch(url, {
    data: { intentLevel: 5, notes: "转换", order, expectedUpdatedAt: visit.updatedAt },
  });
  expect((await convert()).status()).toBe(400);
  expect((await (await request.get(url)).json()).item).toMatchObject({ intentLevel: 3, notes: null });
  const ordered = (await (await convert(example())).json()).item;
  expect(ordered.order).toMatchObject({ ...example(), deliveredAt: null });
  const id = ordered.order.id;
  expect((await convert(example())).status()).toBe(409);
  expect((await request.patch(url, { data: { intentLevel: 2 } })).status()).toBe(400);
  const edited = await request.patch(url, { data: {
    expectedUpdatedAt: ordered.updatedAt,
    order: { ...example(), quantity: 1, products: [product(6, "库存提醒")], prepaidAmount: 0 },
  } });
  expect(edited.ok()).toBe(true);
  const saved = (await edited.json()).item;
  expect(saved.order).toMatchObject({ id, quantity: 1, prepaidAmount: "0.00", products: [product(6, "库存提醒")] });
  expect((await request.delete(url)).status()).toBe(409);
  const search = (await (await request.get("/api/orders", { params: { q: prefix } })).json());
  expect(search.total).toBe(1);
  expect(search.items[0]).toMatchObject({ id, quantity: 1 });
  expect((await request.delete(url, { params: { confirmOrderId: id, expectedUpdatedAt: saved.updatedAt } })).ok()).toBe(true);
  expect((await request.get("/api/orders/" + id)).status()).toBe(404);
});

test("只允许已交付订单更新售后，重复交付和过期编辑不会覆盖新内容", async ({ request, prefix }) => {
  const result = await request.post("/api/visits", {
    data: { shopName: prefix, intentLevel: 5, order: example() },
  });
  const { item } = await result.json();
  expect(item.order).toMatchObject({ ...example(), deliveredAt: null });
  const orderUrl = "/api/orders/" + item.order.id;
  const action = (data: object) => request.patch(orderUrl, { data });
  const deliver = { action: "deliver", expectedUpdatedAt: item.updatedAt };
  const service = { action: "afterSales", afterSalesNotes: " 已验收 ", expectedUpdatedAt: item.updatedAt };
  expect((await action(service)).status()).toBe(409);
  expect((await action({ ...deliver, totalAmount: 2 })).status()).toBe(400);
  expect((await action(deliver)).status()).toBe(200);
  expect((await action(deliver)).status()).toBe(409);
  const delivered = (await (await request.get(orderUrl)).json()).item;
  expect(delivered.deliveredAt).toBeTruthy();
  const stale = await request.patch("/api/visits/" + item.id, {
    data: { order: example(), expectedUpdatedAt: item.updatedAt },
  });
  expect(stale.status()).toBe(409);
  const edit = { ...service, expectedUpdatedAt: delivered.visit.updatedAt };
  expect((await action({ ...edit, afterSalesNotes: "长".repeat(2001) })).status()).toBe(400);
  expect((await action(edit)).status()).toBe(200);
  expect((await action(edit)).status()).toBe(409);
  const latest = (await (await request.get(orderUrl)).json()).item;
  expect(latest).toMatchObject({ ...example(), afterSalesNotes: "已验收" });
  const locked = await request.patch("/api/visits/" + item.id, {
    data: { order: { ...example(), totalAmount: "3500" }, expectedUpdatedAt: latest.visit.updatedAt },
  });
  expect(locked.status()).toBe(409);
  expect((await action({ ...edit, expectedUpdatedAt: latest.visit.updatedAt, afterSalesNotes: "" })).ok()).toBe(true);
  expect((await (await request.get(orderUrl)).json()).item.afterSalesNotes).toBeNull();
});

test("明确接受展开订单，逐件排期后可从三个菜单完成交付和售后", async ({ page, prefix }, info) => {
  const nav = page.getByRole("navigation", { name: "业务菜单" });
  await page.goto("/visits/new");
  await page.getByPlaceholder("输入店铺名称").fill(prefix + "松果书屋");
  await expect(page.getByLabel("总金额", { exact: true })).toHaveCount(0);
  await page.getByRole("radio", { name: /明确接受/ }).check();
  await page.getByLabel("总金额", { exact: true }).fill("8800.60");
  await page.getByLabel("预付金额", { exact: true }).fill("3000.50");
  await expect(page.getByText("¥5,800.10")).toBeVisible();
  const count = page.getByLabel("销售产品数量", { exact: true });
  await count.fill("2");
  await page.getByLabel("产品 1 开发内容").fill("预约小程序");
  await page.getByLabel("产品 1 生产日期").fill(at(0));
  await page.getByLabel("产品 2 开发内容").fill("会员中心");
  await page.getByLabel("产品 2 生产日期").fill(at(1));
  await count.fill("1");
  await expect(page.getByLabel("产品 2 生产日期")).toHaveCount(0);
  await count.fill("2");
  await expect(page.getByLabel("产品 2 生产日期")).toHaveValue(at(1));
  await page.getByLabel("销售备注", { exact: true }).fill("先付定金");
  await page.getByLabel("生产备注", { exact: true }).fill("先做会员登录");
  await page.getByLabel("售后备注", { exact: true }).fill("首月免费维护");
  await page.getByRole("radio", { name: /有点兴趣/ }).check();
  await expect(page.getByLabel("总金额", { exact: true })).not.toBeVisible();
  await page.getByRole("radio", { name: /明确接受/ }).check();
  await expect(page.getByLabel("产品 1 开发内容")).toHaveValue("预约小程序");
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("order-form.png"), fullPage: true });
  await page.getByRole("button", { name: "保存并创建订单" }).click();
  await expect(page.getByRole("heading", { name: "订单详情" })).toBeVisible();
  await expect(page.getByText("先付定金", { exact: true })).toBeVisible();
  await expect(page.getByText("首月免费维护", { exact: true })).toBeVisible();
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("order-detail.png"), fullPage: true });
  await nav.getByRole("link", { name: "售后服务" }).click();
  await expect(page.getByRole("heading", { name: "售后服务" })).toBeVisible();
  await expect(page.getByText(prefix + "松果书屋")).toHaveCount(0);
  await nav.getByRole("link", { name: "开发日期表" }).click();
  await expect(page.getByText("预约小程序", { exact: true })).toBeVisible();
  await expect(page.getByText("会员中心", { exact: true })).toBeVisible();
  await expect(page.getByText("先做会员登录", { exact: true }).first()).toBeVisible();
  await nav.getByRole("link", { name: "订单信息查询" }).click();
  const search = page.getByRole("searchbox");
  await search.fill(prefix);
  await search.press("Enter");
  await expect(page.getByText("松果书屋", { exact: false }).first()).toBeVisible();
  await page.getByRole("link", { name: new RegExp(prefix) }).first().click();
  await page.getByRole("button", { name: "标记已交付" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "确认交付" }).click();
  await expect(page.getByText("已交付", { exact: true }).first()).toBeVisible();
  await nav.getByRole("link", { name: "售后服务" }).click();
  const service = page.getByRole("region", { name: "售后服务列表" });
  await service.getByRole("row").filter({ hasText: prefix }).getByRole("button", { name: "编辑售后备注" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("textbox")).toHaveValue("首月免费维护");
  await dialog.getByRole("textbox").fill("已远程协助升级");
  await dialog.getByRole("button", { name: "保存备注" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("已远程协助升级")).toBeVisible();
  await page.reload();
  await expect(page.getByText("已远程协助升级")).toBeVisible();
});

test("近期七天按产品日期预览并支持翻周、跳转和返回订单", async ({ page, request, prefix }) => {
  const { item } = await (await request.post("/api/visits", { data: {
    shopName: prefix, intentLevel: 5, order: { ...example(), quantity: 4,
      products: [product(-1, "昨天的排期"), product(0, "今天的排期"), product(6, "第七天排期"), product(7, "下周排期")] },
  } })).json();
  await page.goto("/schedule");
  await expect(page.getByText("今天的排期", { exact: true })).toBeVisible();
  await expect(page.getByText("第七天排期", { exact: true })).toBeVisible();
  await expect(page.getByText("昨天的排期", { exact: true })).toHaveCount(0);
  await expect(page.getByText("下周排期", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "后 7 天" }).click();
  await page.getByText("下周排期", { exact: true }).click();
  await expect(page).toHaveURL(new RegExp("/orders/" + item.order.id));
  await page.getByRole("link", { name: "编辑订单" }).click();
  await page.getByLabel("销售备注", { exact: true }).fill("已核对排期");
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByText("已核对排期")).toBeVisible();
  await page.getByRole("link", { name: "返回开发日期表" }).click();
  await expect(page.getByText("下周排期", { exact: true })).toBeVisible();
  await page.getByLabel("起始日期").fill(at(-1));
  await page.getByRole("button", { name: "查看排期" }).click();
  await expect(page.getByText("昨天的排期", { exact: true })).toBeVisible();
});

test("手机补录订单时同日和顺排只填空，编辑和删除同步更新排期", async ({ page, create, request }, info) => {
  const visit = await create({ shopName: "朝阳花店", contactName: "李女士", intentLevel: 4 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/visits/" + visit.id + "/edit");
  await page.getByRole("radio", { name: /明确接受/ }).check();
  await page.getByLabel("总金额", { exact: true }).fill("2400");
  await page.getByLabel("预付金额", { exact: true }).fill("2500");
  await expect(page.getByText("预付金额不能超过总金额")).toBeVisible();
  await page.getByLabel("预付金额", { exact: true }).fill("0");
  await page.getByRole("button", { name: "增加产品数量" }).click();
  await page.getByRole("button", { name: "增加产品数量" }).click();
  await expect(page.getByLabel("销售产品数量")).toHaveValue("3");
  await page.getByLabel("产品 1 生产日期").fill(at());
  await page.getByLabel("产品 2 生产日期").fill(at(4));
  await page.getByRole("button", { name: "逐日顺排" }).click();
  await expect(page.getByLabel("产品 3 生产日期")).toHaveValue(at(2));
  await expect(page.getByLabel("产品 2 生产日期")).toHaveValue(at(4));
  await page.getByLabel("产品 3 生产日期").clear();
  await page.getByRole("button", { name: "同一天" }).click();
  await expect(page.getByLabel("产品 3 生产日期")).toHaveValue(at());
  await page.getByLabel("产品 3 开发内容").fill("门店收银");
  await page.getByLabel("售后备注", { exact: true }).fill("提供一年维护");
  if (process.env.CRM_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ caret: "initial", path: info.outputPath("order-form-390.png"), fullPage: true });
  }
  await page.getByRole("button", { name: "保存并创建订单" }).click();
  await expect(page.getByRole("heading", { name: "订单详情" })).toBeVisible();
  await expect(page.getByText("李女士")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1);
  await page.getByRole("link", { name: "编辑订单" }).click();
  await expect(page.getByRole("radio", { name: /有点兴趣/ })).toBeDisabled();
  await expect(page.getByLabel("产品 3 开发内容")).toHaveValue("门店收银");
  await expect(page.getByLabel("售后备注", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "减少产品数量" }).click();
  await page.getByLabel("产品 2 开发内容").fill("线上商城");
  await page.getByLabel("产品 2 生产日期").fill(at(2));
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByRole("heading", { name: "订单详情" })).toBeVisible();
  await expect(page.getByText("线上商城")).toBeVisible();
  await expect(page.getByText("门店收银")).toHaveCount(0);
  await expect(page.getByText("提供一年维护")).toBeVisible();
  await page.getByRole("link", { name: "查看拜访记录" }).click();
  await expect(page.getByRole("link", { name: /查看订单 DD/ })).toBeVisible();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("全部产品排期和售后备注");
  await page.getByRole("button", { name: "同时删除拜访与订单" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect((await request.get("/api/orders/" + id)).status()).toBe(404);
  await page.goto("/schedule");
  await expect(page.getByText("线上商城")).toHaveCount(0);
});

test("订单搜索匹配单号、电话、业务员和非首件产品，按状态统计和分页", async ({ page, request, prefix, create }) => {
  const result = await request.post("/api/visits", { data: {
    shopName: prefix + "百货", intentLevel: 5, contactName: "韩女士", contactPhone: "010-12008800",
    salesperson: "小林", order: { ...example(), products: [product(5), product(1, "订货单_100%")] },
  } });
  const { item } = await result.json();
  const order = item.order;
  const number = "DD" + String(order.id).padStart(6, "0");
  for (const q of [number, "12008800", "韩女士", "小林", "预约小程序", "_100%"]) {
    const response = await request.get("/api/orders", { params: { q } });
    const { total, items } = await response.json();
    expect(total, q).toBe(1);
    expect(items[0]).toMatchObject({ id: order.id, quantity: 2, firstProduct: { name: "订货单_100%" } });
  }
  const url = "/api/orders/" + order.id;
  expect((await request.patch(url, { data: { action: "deliver", expectedUpdatedAt: item.updatedAt } })).ok()).toBe(true);
  for (let index = 0; index < 20; index++) await create({ intentLevel: 5, shopName: "茶坊" + index });
  await page.goto("/orders?q=" + encodeURIComponent(prefix));
  await expect(page.getByText("¥3,999.99", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "下一页" }).click();
  await expect(page.getByText(number, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /百货/ }).click();
  await page.getByRole("link", { name: "返回订单列表" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue(prefix);
  await expect(page.getByText("2 / 2")).toBeVisible();
  await page.getByLabel("交付状态").selectOption("delivered");
  await page.getByRole("button", { name: "查询" }).click();
  await expect(page).toHaveURL(/status=delivered/);
  await expect(page.getByText("¥1,999.99", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.getByRole("searchbox").fill("无此订单" + prefix);
  await page.getByRole("button", { name: "查询" }).click();
  await expect(page.getByText("没有匹配的订单")).toBeVisible();
  await page.getByRole("link", { name: "清空筛选" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(page.getByLabel("交付状态")).toHaveValue("all");
});

test("已交付订单锁定排期，售后编辑冲突保留草稿并支持重新加载", async ({ page, request, create }) => {
  const visit = await create({ intentLevel: 5 });
  const url = "/api/orders/" + visit.order!.id;
  await request.patch(url, { data: { action: "deliver", expectedUpdatedAt: visit.updatedAt } });
  const delivered = (await (await request.get(url)).json()).item;
  await page.goto("/visits/" + visit.id + "/edit");
  await expect(page.getByText(/金额和排期已锁定/)).toBeVisible();
  await expect(page.getByLabel("产品 1 生产日期")).toHaveCount(0);
  await page.goto("/after-sales");
  await page.getByRole("button", { name: "编辑售后备注" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("本地待保存的内容");
  const updated = await request.patch(url, { data: {
    action: "afterSales", expectedUpdatedAt: delivered.visit.updatedAt, afterSalesNotes: "同事修改的内容",
  } });
  expect(updated.ok()).toBe(true);
  await dialog.getByRole("button", { name: "保存备注" }).click();
  await expect(dialog.getByRole("alert")).toContainText("已更新");
  await expect(dialog.getByRole("textbox")).toHaveValue("本地待保存的内容");
  await dialog.getByRole("button", { name: "关闭并刷新" }).click();
  await expect(page.getByText("同事修改的内容")).toBeVisible();
  await page.getByRole("button", { name: "编辑售后备注" }).click();
  await dialog.getByRole("textbox").clear();
  await dialog.getByRole("button", { name: "保存备注" }).click();
  await expect(page.getByText("暂无备注")).toBeVisible();
});

test("订单表单、列表、详情、日期表及售后服务在 320 像素至桌面都能使用", async ({ page, request, prefix }, info) => {
  const { item } = await (await request.post("/api/visits", { data: {
    shopName: prefix + "街角咖啡", intentLevel: 5, contactName: "顾店长",
    salesperson: "小张", contactPhone: "010-12345678", address: "长安街 12 号",
    order: example(),
  } })).json();
  const { item: long } = await (await request.post("/api/visits", { data: {
    shopName: prefix + "N".repeat(95), intentLevel: 5, contactName: "L".repeat(58),
    salesperson: "L".repeat(50), contactPhone: "1".repeat(38), address: "A".repeat(155),
    order: { ...example(), totalAmount: "9999999999.99", prepaidAmount: "9999999998.00",
      products: [product(0,"P".repeat(119)),product(5)], productionNotes: "J".repeat(160), afterSalesNotes: "S".repeat(195) },
  } })).json();
  const open = async (path: string, name: string) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const width of [1280, 884, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const nav = page.getByRole("navigation", { name: "业务菜单" });
      await expect(nav.getByRole("link", { name: "售后服务" })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name + "-" + width).toBe(width);
      if (process.env.CRM_SCREENSHOTS && [1280, 390, 320].includes(width)) {
        await page.screenshot({ caret: "initial", path: info.outputPath(name + "-" + width + ".png"), fullPage: true });
      }
    }
  };
  await open("/visits/new?order=1", "new-order");
  await expect(page.getByRole("radio", { name: /明确接受/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "保存并创建订单" })).toBeInViewport();
  await open("/orders", "orders");
  await open("/orders/" + long.order.id, "long-order-detail");
  await open("/orders/" + item.order.id, "normal-order-detail");
  await open("/schedule", "schedule");
  for (const v of [long, item]) {
    expect((await request.patch("/api/orders/" + v.order.id, {
      data: { action: "deliver", expectedUpdatedAt: v.updatedAt },
    })).ok()).toBe(true);
  }
  await open("/after-sales", "service");
  await page.getByRole("button", { name: "编辑售后备注" }).first().click();
  await expect(page.getByRole("dialog").getByRole("textbox")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("迁移前的明确接受记录保留原值，可从详情补单且不重复创建拜访", async ({ page, request, prefix }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  // 仅在测试库模拟旧版本写入的「明确接受但没有订单」。
  const old = await db.visit.create({ data: {
    shopName: prefix + "园艺店", intentLevel: 5, address: "保留旧地址", notes: "原始拜访",
  } }).finally(() => db.$disconnect());
  await page.goto("/visits/" + old.id);
  await page.getByRole("link", { name: "补录订单信息" }).click();
  await expect(page.getByLabel("详细地址")).toHaveValue("保留旧地址");
  await expect(page.getByLabel("陌拜备注")).toHaveValue("原始拜访");
  await page.getByLabel("总金额", { exact: true }).fill("300");
  await page.getByLabel("预付金额", { exact: true }).fill("300");
  await page.getByLabel("产品 1 生产日期").fill(at(1));
  await page.getByRole("button", { name: "保存并创建订单" }).click();
  await expect(page.getByRole("heading", { name: "订单详情" })).toBeVisible();
  const result = await request.get("/api/visits", { params: { q: prefix } });
  const rows = await result.json();
  expect(rows.total).toBe(1);
  expect(rows.items[0]).toMatchObject({ id: old.id, intentLevel: 5, notes: old.notes, address: old.address });
  expect(rows.items[0].order.id).toBeTruthy();
});

test("两个页面同时交付同一订单时只允许一次成功，售后备注同样受版本保护", async ({ request, create }) => {
  const visit = await create({ intentLevel: 5 });
  const path = "/api/orders/" + visit.order!.id;
  const update = (data: object) => request.patch(path, { data });
  const deliver = { action: "deliver", expectedUpdatedAt: visit.updatedAt };
  const results = await Promise.all([update(deliver), update(deliver)]);
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
  const current = (await (await request.get(path)).json()).item;
  const notes = ["已回访", "等待反馈"];
  const saves = await Promise.all(notes.map((afterSalesNotes) => update({
    action: "afterSales", expectedUpdatedAt: current.visit.updatedAt, afterSalesNotes,
  })));
  expect(saves.map((r) => r.status()).sort()).toEqual([200, 409]);
  const latest = (await (await request.get(path)).json()).item;
  expect(latest.afterSalesNotes).toBe(notes[saves.findIndex((r) => r.ok())]);
});

test("未完成的订单不会提交，改选其他意愿后只保存拜访", async ({ page, request, prefix }) => {
  await page.goto("/visits/new?order=1");
  await page.getByPlaceholder("输入店铺名称").fill(prefix + "临时店");
  await page.getByLabel("总金额", { exact: true }).fill("250");
  await page.getByLabel("预付金额", { exact: true }).fill("15");
  await page.getByLabel("产品 1 开发内容").fill("开发内容草稿");
  await page.getByRole("button", { name: "保存并创建订单" }).click();
  await expect(page.getByLabel("产品 1 生产日期")).toBeFocused();
  await page.getByRole("radio", { name: /有点兴趣/ }).check();
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  const { total, items } = await (await request.get("/api/visits", { params: { q: prefix } })).json();
  expect(total).toBe(1);
  expect(items[0]).toMatchObject({ intentLevel: 3, order: null });
});
