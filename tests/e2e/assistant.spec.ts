import { test, expect } from "./fixtures";

test("AI 助手排在首位，拒绝非新增任务且不创建数据", async ({ page, prefix, request }) => {
  await page.goto("/");
  const first = page.getByRole("navigation", { name: "业务菜单" }).getByRole("link").first();
  await expect(first).toHaveAccessibleName("AI 助手");
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(first).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveTitle(/^AI 助手/);
  const box = page.getByRole("textbox", { name: "输入消息" });
  const send = page.getByRole("button", { name: "发送", exact: true });
  await expect(send).toBeDisabled();
  await box.fill("   ");
  await expect(send).toBeDisabled();
  await box.fill("查询本月新增订单 " + prefix);
  await box.press("Enter");
  const log = page.getByRole("log");
  await expect(log).toContainText("只支持新增陌拜记录和新增订单");
  await expect(log.getByRole("button")).toHaveCount(0);
  await expect(box).toHaveValue("");
  expect((await (await request.get("/api/visits", { params: { q: prefix } })).json()).total).toBe(0);
});

test("中转收到完整的客户反馈，模型返回不支持时没有草稿或写入", async ({ request, prefix }) => {
  const message = "今天去" + prefix + "球馆莫拜了，客户问多少钱？他说如果价格合适就合作。";
  const response = await request.post("/api/assistant", { data: { message } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({
    intent: "visit", draft: { shopName: prefix + "球馆", notes: "客户询价，价格合适再合作" },
  });
  for (const text of ["新增陌拜记录并帮我查今天的订单", "先别录入这笔订单", "今天天气怎么样"]) {
    const reply = await request.post("/api/assistant", { data: { message: text } });
    expect(reply.status()).toBe(200);
    expect(await reply.json()).toEqual({ intent: "unsupported" });
  }
  for (const path of ["/api/visits", "/api/orders"]) {
    expect((await (await request.get(path, { params: { q: prefix } })).json()).total).toBe(0);
  }
});

test("模型返回未定义的任务时提示格式错误并保留输入，不能误报暂不支持", async ({ page }) => {
  await page.goto("/assistant");
  const box = page.getByRole("textbox", { name: "输入消息" });
  const message = "帮我查一下这份报价";
  await box.fill(message);
  await box.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("在线模型未返回有效的录入信息");
  await expect(box).toHaveValue(message);
  await expect(page.getByText(/这项任务暂不支持/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /核对订单|核对陌拜记录/ })).toHaveCount(0);
});

test("模型漏填的金额保持空白，缺少件数时核对表单能显示全部排期", async ({ page, prefix }) => {
  await page.goto("/assistant");
  const box = page.getByRole("textbox", { name: "输入消息" });
  await box.fill("给" + prefix + "花店开单，预付３００元，第二件2027年3月1日生产");
  await box.press("Enter");
  await page.getByRole("button", { name: "核对订单" }).click();
  await expect(page.getByLabel("预付金额", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("销售产品数量", { exact: true })).toHaveValue("2");
  await expect(page.getByLabel("产品 1 生产日期")).toHaveValue("");
  await expect(page.getByLabel("产品 2 生产日期")).toHaveValue("2027-03-01");
});

test("助手请求仍校验正文格式和长度", async ({ request }) => {
  const overLimit = await request.post("/api/assistant", { data: { message: "长".repeat(12000) } });
  expect(overLimit.status()).toBe(413);
  for (const data of [{ message: " " }, { message: "长".repeat(2001) }, { message: "新增订单", action: "deliver" }]) {
    expect((await request.post("/api/assistant", { data })).status()).toBe(400);
  }
});

test("口述拜访含负责人、停顿和然后时，生成高意向陌拜草稿，不创建订单", async ({ page, prefix, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  const shop = prefix + "星河篮球公园";
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("今天去" + shop + "拜访了他们的负责人呃王老板,然后他很有意向。");
  await input.press("Enter");
  const log = page.getByRole("log");
  for (const value of [shop, "王老板", "比较有意向", "未保存"]) {
    await expect(log.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(log.getByRole("button", { name: "核对订单" })).toHaveCount(0);
  await log.getByRole("button", { name: "核对陌拜记录" }).click();
  await expect(page.getByPlaceholder("输入店铺名称")).toHaveValue(shop);
  await expect(page.getByLabel("联系人", { exact: true })).toHaveValue("王老板");
  await expect(page.getByRole("radio", { name: /比较有意向/ })).toBeChecked();
  expect((await (await request.get("/api/visits", { params: { q: prefix } })).json()).total).toBe(0);
});

test("语音接口拒绝缺失或不符合格式的音频", async ({ request }) => {
  const url = "/api/assistant/speech";
  expect((await request.post(url, { data: { message: "新增订单" } })).status()).toBe(415);
  const headers = { "Content-Type": "application/octet-stream" };
  expect((await request.post(url, { headers, data: Buffer.alloc(300) })).status()).toBe(400);
  expect((await request.post(url, { headers, data: Buffer.alloc(32000) })).status()).toBe(422);
  expect((await request.post(url, { headers, data: Buffer.alloc(2000000) })).status()).toBe(413);
});

test("陌拜消息提取店名、电话、意愿和地址，核对前没有写入，返回可继续对话", async ({ page, prefix, request }, info) => {
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await expect(input).toBeVisible();
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("assistant-home.png") });
  const shop = prefix + "星河咖啡";
  await input.fill("帮我新增一条陌拜记录，店名" + shop + "，联系人刘女士，电话 13800138000，地址人民路 18 号，比较有意向");
  await input.press("Shift+Enter");
  await expect(input).toHaveValue(/\n$/);
  await page.getByRole("button", { name: "发送", exact: true }).click();
  const review = page.getByRole("button", { name: "核对陌拜记录" });
  await expect(review).toBeVisible({ timeout: 12000 });
  expect((await (await request.get("/api/visits", { params: { q: prefix } })).json()).total).toBe(0);
  await review.click();
  await expect(page.getByPlaceholder("输入店铺名称")).toHaveValue(shop);
  await expect(page.getByLabel("联系人", { exact: true })).toHaveValue("刘女士");
  await expect(page.getByLabel("联系电话")).toHaveValue("13800138000");
  await expect(page.getByLabel("详细地址")).toHaveValue("人民路 18 号");
  await expect(page.getByRole("radio", { name: /比较有意向/ })).toBeChecked();
  expect(page.url()).not.toContain("13800138000");
  await page.getByRole("button", { name: "返回对话" }).click();
  await expect(review).toBeVisible();
  await review.click();
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  await expect(page.getByText(shop, { exact: true }).first()).toBeVisible();
  const saved = await (await request.get("/api/visits", { params: { q: prefix } })).json();
  expect(saved.total).toBe(1);
  expect(saved.items[0]).toMatchObject({ shopName: shop, intentLevel: 4, order: null });
});

test("口语订单转为可编辑草稿，产品数量、金额和生产排期沿用正式表单校验", async ({ page, prefix, request }, info) => {
  const shop = prefix + "青柠书店";
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("帮我给" + shop + "开一单，总金额三千二百元，预付八百元，两件产品，第一件2027年1月3日生产，第二件2027年1月5日生产，销售备注老客户");
  await input.press("Enter");
  const confirm = page.getByRole("button", { name: "核对订单" });
  await expect(confirm).toBeVisible({ timeout: 12000 });
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("assistant-order.png") });
  expect((await (await request.get("/api/orders", { params: { q: prefix } })).json()).total).toBe(0);
  await confirm.click();
  await expect(page.getByPlaceholder("输入店铺名称")).toHaveValue(shop);
  await expect(page.getByRole("radio", { name: /明确接受/ })).toBeChecked();
  await expect(page.getByLabel("总金额", { exact: true })).toHaveValue("3200");
  await expect(page.getByLabel("预付金额", { exact: true })).toHaveValue("800");
  await expect(page.getByLabel("销售产品数量", { exact: true })).toHaveValue("2");
  await expect(page.getByLabel("产品 1 生产日期")).toHaveValue("2027-01-03");
  await expect(page.getByLabel("产品 2 生产日期")).toHaveValue("2027-01-05");
  await expect(page.getByLabel("销售备注", { exact: true })).toHaveValue("老客户");
  await page.getByLabel("预付金额", { exact: true }).fill("900");
  await page.getByRole("button", { name: "保存并创建订单" }).click();
  await expect(page.getByRole("heading", { name: "订单详情" })).toBeVisible();
  await expect(page.getByText("¥2,300.00")).toBeVisible();
  expect((await (await request.get("/api/orders", { params: { q: prefix } })).json()).total).toBe(1);
});

test("助手快捷输入和新对话可用，在手机和桌面不遮挡输入或其他菜单", async ({ page }, info) => {
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  const mic = page.getByRole("button", { name: "语音输入", exact: true });
  await expect(input).toBeVisible();
  for (const width of [1440, 1121, 960, 851, 768, 561, 390, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 820 });
    await expect(mic).toBeInViewport();
    await expect(input).toBeInViewport();
    await expect(page.getByRole("button", { name: "发送", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBe(width);
    if (process.env.CRM_SCREENSHOTS && [1440, 851, 390, 320].includes(width)) {
      await page.screenshot({ caret: "initial", path: info.outputPath("assistant-" + width + ".png") });
    }
  }
  await page.getByRole("button", { name: /新增陌拜记录/ }).click();
  await expect(input).not.toHaveValue("");
  await input.fill("帮我新增陌拜记录");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "核对陌拜记录" })).toBeVisible({ timeout: 12000 });
  await input.fill("给我讲个笑话");
  await input.press("Enter");
  await expect(page.getByRole("log")).toContainText("只支持新增陌拜记录和新增订单");
  await page.getByRole("button", { name: "新对话" }).click();
  await expect(page.getByText("给我讲个笑话")).toHaveCount(0);
  await expect(input).toHaveValue("");
});

test("中文选词不发送，失败保留输入，等待回复时无法重复发送或打开旧草稿", async ({ page }) => {
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("新增陌拜记录");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await expect(input).toHaveValue("新增陌拜记录");
  await page.route("**/api/assistant", (route) => route.abort(), { times: 1 });
  await input.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("消息已保留");
  await expect(input).toHaveValue("新增陌拜记录");
  await input.press("Enter");
  const draft = page.getByRole("button", { name: "核对陌拜记录" });
  await expect(draft).toBeVisible();
  let reply!: () => void;
  const hold = new Promise<void>((resolve) => { reply = resolve; });
  await page.route("**/api/assistant", async (route) => {
    await hold;
    await route.fulfill({ json: { intent: "unsupported" } });
  }, { times: 1 });
  try {
    await input.fill("新增订单");
    await input.press("Enter");
    await expect(page.getByRole("button", { name: "发送", exact: true })).toBeDisabled();
    await expect(draft).toBeDisabled();
    await page.getByRole("button", { name: "新对话" }).click();
    await expect(page.getByRole("log")).toHaveCount(0);
  } finally {
    reply();
  }
  await expect(input).toHaveValue("");
});

test("手机核对时未知意愿不能直接提交，长消息和菜单不挤出屏幕", async ({ page, prefix, request }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("长".repeat(2000));
  await expect(page.getByRole("button", { name: "语音输入", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "发送", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await input.fill("新增一条陌拜记录，店名" + prefix + "花店");
  await input.press("Enter");
  const review = page.getByRole("button", { name: "核对陌拜记录" });
  await expect(review).toBeInViewport();
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("assistant-chat-mobile.png") });
  await review.click();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  expect(await page.getByRole("radio").first().evaluate((node: HTMLInputElement) => node.validity.valueMissing)).toBe(true);
  expect((await (await request.get("/api/visits", { params: { q: prefix } })).json()).total).toBe(0);
  await page.getByRole("button", { name: "返回对话" }).click();
  await expect(review).toBeInViewport();
});

test("首位新菜单与拜访总览操作在各断点可分别点击", async ({ page }, info) => {
  await page.goto("/visits");
  const brand = page.getByRole("link", { name: /首页$/ });
  const add = page.getByRole("link", { name: "新增陌拜", exact: true });
  const overview = page.getByRole("region", { name: "拜访概览" });
  for (const width of [1440, 1121, 1081, 960, 951, 851, 850, 849, 768, 701, 561, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    const links = await page.getByRole("navigation", { name: "业务菜单" }).getByRole("link").all();
    expect(links).toHaveLength(5);
    const top = (await links[0].boundingBox())!.y;
    expect(top, "菜单在第一行 " + width).toBeLessThan(2);
    for (const link of links) {
      expect((await link.boundingBox())!.y, "五项菜单同一行 " + width).toBe(top);
    }
    await expect(brand).toBeVisible({ visible: width >= 850 });
    await expect(add).toHaveCount(1);
    const action = (await add.boundingBox())!;
    const card = (await overview.boundingBox())!;
    if (width < 850) {
      await expect(overview.getByRole("link", { name: "新增陌拜" })).toBeVisible();
      expect(action.y).toBeGreaterThanOrEqual(card.y);
      expect(action.y - card.y).toBeLessThan(30);
      expect(card.x + card.width - action.x - action.width).toBeGreaterThanOrEqual(0);
      expect(card.x + card.width - action.x - action.width).toBeLessThan(30);
    } else {
      expect(action.y + action.height).toBeLessThanOrEqual(card.y);
    }
    for (const link of [...links, add]) {
      const unobstructed = await link.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return [0.05, 0.95].every((x) => node.contains(document.elementFromPoint(rect.x + rect.width * x, rect.y + rect.height / 2)));
      });
      expect(unobstructed, width + " " + await link.innerText()).toBe(true);
    }
    if (process.env.CRM_SCREENSHOTS && [1121, 850, 849, 390, 320].includes(width)) {
      await page.screenshot({ caret: "initial", path: info.outputPath("assistant-nav-" + width + ".png") });
    }
  }
});

test("手机从概览卡新增可返回原地图与筛选，返回入口不会挡住首行菜单", async ({ page, prefix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/visits?view=map&q=" + encodeURIComponent(prefix) + "&intent=4&sort=asc");
  const original = page.url();
  const card = page.getByRole("region", { name: "拜访概览" });
  await card.getByRole("link", { name: "新增陌拜" }).click();
  const back = page.getByRole("link", { name: "返回列表" });
  const nav = page.getByRole("navigation", { name: "业务菜单" });
  await expect(back).toBeInViewport();
  for (const width of [849, 768, 701, 700, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const bar = (await nav.boundingBox())!;
    expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await back.click({ trial: true });
    await page.getByRole("button", { name: "保存陌拜记录" }).click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await back.click();
  await expect(page).toHaveURL(original);
  await expect(page.getByRole("button", { name: "地图", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("手机软键盘压缩可视区域时，输入框、语音和发送按钮保持可见", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/assistant");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("新增订单，店名临江书店");
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, "height", { value: 438, configurable: true });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  });
  for (const control of [input, page.getByRole("button", { name: "语音输入" }), page.getByRole("button", { name: "发送", exact: true })]) {
    await expect.poll(() => control.evaluate((node) => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(438);
  }
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "核对订单" })).toBeInViewport();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, "height", { value: 844, configurable: true });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  });
  await expect.poll(() => input.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThan(500);
});

test("中转返回的有效字段可核对，浏览器不接收密钥或直接访问模型", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (["zkee.ai", "api.zkee.ai"].includes(new URL(req.url()).hostname) || new URL(req.url()).port === "3178") {
      external.push(req.url());
    }
  });
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "输入消息" })).toBeEnabled();
  expect(await page.content()).not.toContain("crm-contract-test");
  const input = page.getByRole("textbox", { name: "输入消息" });
  await input.fill("帮我记下今天的陌拜，美好小馆做餐饮的，王女士说想了解一下");
  await input.press("Enter");
  await page.getByRole("button", { name: "核对陌拜记录" }).click();
  await expect(page.getByPlaceholder("输入店铺名称")).toHaveValue("美好小馆");
  await expect(page.getByLabel("联系人", { exact: true })).toHaveValue("王女士");
  await expect(page.getByPlaceholder("如餐饮、零售、美业")).toHaveValue("餐饮");
  await expect(page.getByRole("radio", { name: /有点兴趣/ })).toBeChecked();
  expect(external).toEqual([]);
});

if (process.env.CRM_TEST_NO_KEY) {
  test("助手首页未配置密钥时可继续手动录入，麦克风和发送都不会启动", async ({ page, request }, info) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/assistant$/);
    await expect(page.getByText(/尚未配置.*API Key/)).toBeVisible();
    await expect(page.getByRole("button", { name: "语音输入", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "发送", exact: true })).toBeDisabled();
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 820 });
      await expect(page.getByRole("img", { name: /GPT 娘/ })).toBeInViewport();
      await expect(page.getByRole("link", { name: /新增陌拜记录/ })).toBeInViewport();
      await expect(page.getByRole("link", { name: /新增订单/ })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (process.env.CRM_SCREENSHOTS) await page.screenshot({ caret: "initial", path: info.outputPath("no-key-" + width + ".png") });
    }
    await page.getByRole("link", { name: /新增陌拜记录/ }).click();
    await expect(page.getByRole("heading", { name: "新增陌拜记录" })).toBeVisible();
    await page.getByRole("link", { name: "AI 助手", exact: true }).click();
    await page.getByRole("link", { name: /新增订单/ }).click();
    await expect(page.getByRole("heading", { name: "新增订单" })).toBeVisible();
    expect((await request.post("/api/assistant", { data: { message: "新增订单" } })).status()).toBe(503);
  });
}
