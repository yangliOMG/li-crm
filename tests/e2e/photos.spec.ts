import { test, expect } from "./fixtures";
import sharp from "sharp";
import { readdir } from "node:fs/promises";

const image = { name: "sample.png", mimeType: "image/png", buffer: Buffer.alloc(0) };

test.beforeAll(async () => {
  image.buffer = await sharp({
    create: { width: 1000, height: 640, channels: 3, background: "#177f59" },
  }).png().toBuffer();
});

test("空图片和内容格式不符的文件不会落盘", async ({ request }) => {
  for (const buffer of [Buffer.alloc(0), Buffer.from("not a photo"), image.buffer.subarray(0, 40)]) {
    const response = await request.post("/api/photos", { multipart: { files: { ...image, buffer } } });
    expect(response.status()).toBe(400);
  }
});

test("主图保持唯一且排在首位，编辑保留原照片，删除后文件不可访问", async ({ request, prefix }) => {
  const form = new FormData();
  for (let i = 0; i < 2; i++) {
    form.append("files", new File([image.buffer], image.name, { type: image.mimeType }));
  }
  const result = await request.post("/api/photos", { multipart: form });
  expect(result.status()).toBe(201);
  const { files } = await result.json();
  const create = await request.post("/api/visits", {
    data: { shopName: prefix, intentLevel: 3, photos: [files[0], { ...files[1], isPrimary: true }] },
  });
  const { item } = await create.json();
  expect(item.photos).toMatchObject([
    { filename: files[1].filename, isPrimary: true },
    { filename: files[0].filename, isPrimary: false },
  ]);
  const url = "/api/visits/" + item.id;
  const update = await request.patch(url, { data: { photos: [files[0]] } });
  expect((await update.json()).item.photos).toMatchObject([{ id: item.photos[1].id, isPrimary: true }]);
  expect((await request.get(files[1].url)).status()).toBe(404);
  expect((await request.get(files[1].url + "?thumb=1")).status()).toBe(404);
  expect((await request.get(files[0].url)).status()).toBe(200);
  expect((await request.delete(url)).ok()).toBe(true);
  expect((await request.get(files[0].url)).status()).toBe(404);
});

test("选择照片只在本地预览，支持改主图并在保存后查看大图", async ({ page, prefix }) => {
  await page.goto("/visits/new");
  await page.getByLabel("店名", { exact: false }).first().fill(prefix + "书店");
  await page.locator('input[type="file"][multiple]').setInputFiles([image, image]);
  await expect(page.getByAltText("门头照片 1")).toHaveAttribute("src", /^blob:/);
  const cover = await page.getByAltText("门头照片 2").getAttribute("src");
  await page.getByRole("button", { name: /设为主图/ }).click();
  await expect(page.getByAltText("门头照片 1")).toHaveAttribute("src", cover!);
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  const entry = page.getByRole("link", { name: new RegExp(prefix + "书店") });
  await expect(entry.locator("img")).toHaveAttribute("src", /thumb=1/);
  await entry.click();
  await page.getByRole("button", { name: "查看门头照片 1" }).click();
  const full = page.getByRole("dialog").getByRole("img");
  await expect(full).toBeVisible();
  await expect.poll(() => full.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1000);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("可解码的缩略图保持原图比例，并且不改动原件", async ({ request, prefix }) => {
  const result = await request.post("/api/photos", { multipart: { files: image } });
  const { files } = await result.json();
  const created = await request.post("/api/visits", { data: { shopName: prefix, intentLevel: 5, photos: files, order: {
      totalAmount: "150", prepaidAmount: "50", quantity: 1, products: [{ productionDate: "2027-01-16" }],
    } } });
  expect(created.ok()).toBe(true);
  const thumb = await request.get(files[0].url + "?thumb=1");
  const meta = await sharp(await thumb.body()).metadata();
  expect(meta.width).toBeLessThanOrEqual(400);
  expect(meta.width! / meta.height!).toBeCloseTo(1000 / 640, 1);
  expect((await (await request.get(files[0].url)).body()).equals(image.buffer)).toBe(true);
});

// 只查看 Playwright 配置中的临时上传目录，同时检查原图和缩略图。
async function savedFiles() {
  try {
    return (await readdir("test-results/uploads", { recursive: true }))
      .filter((name) => name !== "thumbs").sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

test("两人同时编辑时，冲突不会留下新照片，表单保留预览和备注", async ({ page, request, create }) => {
  const visit = await create();
  const url = "/api/visits/" + visit.id;
  await page.goto("/visits/" + visit.id + "/edit");
  await page.getByLabel("陌拜备注").fill("本地草稿");
  await page.locator('input[type="file"][multiple]').setInputFiles(image);
  const before = await savedFiles();
  expect((await request.patch(url, { data: { notes: "他人刚保存" } })).ok()).toBe(true);
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("记录已被更新");
  expect(await savedFiles()).toEqual(before);
  await expect(page.getByAltText("门头照片 1")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByLabel("陌拜备注")).toHaveValue("本地草稿");
  expect((await (await request.get(url)).json()).item).toMatchObject({ notes: "他人刚保存", photos: [] });
});

test("编辑时一并提交原照片与新主图，保留原照片编号", async ({ page, request, prefix }) => {
  const upload = await request.post("/api/photos", { multipart: { files: image } });
  const { files } = await upload.json();
  const result = await request.post("/api/visits", {
    data: { shopName: prefix, intentLevel: 4, photos: files },
  });
  const { item } = await result.json();
  const writes: string[] = [];
  page.on("request", (req) => {
    if (["POST", "PATCH"].includes(req.method())) writes.push(new URL(req.url()).pathname);
  });
  await page.goto("/visits/" + item.id + "/edit");
  await page.locator('input[type="file"][multiple]').setInputFiles(image);
  await page.getByRole("button", { name: /设为主图/ }).click();
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByRole("button", { name: "查看门头照片 2" })).toBeVisible();
  const url = "/api/visits/" + item.id;
  expect(writes).toEqual([url]);
  const saved = (await (await request.get(url)).json()).item;
  expect(saved.photos).toMatchObject([{ isPrimary: true }, { isPrimary: false, id: item.photos[0].id }]);
});

test("同批有损坏的图片时撤销本批文件，修正后可以直接重试", async ({ page, prefix, request }) => {
  const before = await savedFiles();
  await page.goto("/visits/new");
  await page.getByLabel("店名", { exact: false }).first().fill(prefix);
  await page.locator('input[type="file"][multiple]').setInputFiles([
    image, { ...image, buffer: Buffer.from("bad image") },
  ]);
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("图片损坏");
  expect(await savedFiles()).toEqual(before);
  const result = await request.get("/api/visits", { params: { q: prefix } });
  expect((await result.json()).total).toBe(0);
  await page.getByRole("button", { name: "移除照片 2" }).click();
  await page.getByRole("button", { name: "保存陌拜记录" }).click();
  await expect(page.getByRole("link", { name: new RegExp(prefix) })).toBeVisible();
  expect(await savedFiles()).toHaveLength(before.length + 2);
});

test("网络请求中断后表单能继续重试，照片只保存一份", async ({ page, prefix }) => {
  const before = await savedFiles();
  await page.goto("/visits/new");
  await page.getByLabel("店名", { exact: false }).first().fill(prefix);
  await page.locator('input[type="file"][multiple]').setInputFiles(image);
  await page.route("**/api/visits", (route) => route.abort("failed"), { times: 1 });
  const save = page.getByRole("button", { name: "保存陌拜记录" });
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("请检查网络");
  await expect(page.getByAltText("门头照片 1")).toHaveAttribute("src", /^blob:/);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole("link", { name: new RegExp(prefix) })).toBeVisible();
  expect(await savedFiles()).toHaveLength(before.length + 2);
});
