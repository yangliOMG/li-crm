import { test, expect } from "./fixtures";

test("创建记录时，只有一个坐标不能静默丢弃位置", async ({ request, prefix }) => {
  const result = await request.post("/api/visits", {
    data: { shopName: prefix, intentLevel: 4, latitude: 30 },
  });
  expect(result.status()).toBe(400);
});

test("编辑时经纬度成对更新，允许一起清空", async ({ request, create }) => {
  const visit = await create({ latitude: 31.23456788, longitude: 121.44 });
  expect(visit.latitude).toBe(31.2345679);
  const url = "/api/visits/" + visit.id;
  expect((await request.patch(url, { data: { latitude: null } })).status()).toBe(400);
  const result = await request.patch(url, { data: { latitude: null, longitude: null, notes: "  " } });
  expect((await result.json()).item).toMatchObject({ latitude: null, longitude: null, notes: null });
});

test("错误日期或颠倒区间会返回明确的参数错误", async ({ request }) => {
  for (const query of ["from=invalid", "from=2026-02-30", "from=2026-06-10&to=2026-06-01"]) {
    expect((await request.get("/api/visits?" + query)).status(), query).toBe(400);
  }
});

test("按北京时间日期筛选包含结束日，排除次日零点", async ({ request, create, prefix }) => {
  await create({ visitedAt: "2026-04-19T15:59:59.999Z" });
  const first = await create({ visitedAt: "2026-04-19T16:00:00.000Z" });
  const last = await create({ visitedAt: "2026-04-20T15:59:59.999Z" });
  await create({ visitedAt: "2026-04-20T16:00:00.000Z" });
  const response = await request.get("/api/visits", {
    params: { q: prefix, from: "2026-04-20", to: "2026-04-20" },
  });
  expect(await response.json()).toMatchObject({ total: 2, items: [{ id: last.id }, { id: first.id }] });
});

test("无效分页参数使用整数默认值，末页数据删除后回到有效页", async ({ request, create, prefix }) => {
  await create();
  const get = (page: string, pageSize: string) =>
    request.get("/api/visits", { params: { q: prefix, page, pageSize } }).then((r) => r.json());
  expect(await get("Infinity", "1.5")).toMatchObject({ page: 1, pageSize: 20, total: 1 });
  expect(await get("9", "101")).toMatchObject({ page: 1, pageSize: 100, total: 1 });
});

test("搜索联系人、电话，按字面匹配百分号和下划线", async ({ request, create, prefix }) => {
  await create({ shopName: "_100%餐厅", contactName: "王" + prefix, contactPhone: "555" + prefix });
  await create({ shopName: "A100元" });
  for (const q of ["王" + prefix, "555" + prefix, prefix + "_100%"]) {
    const response = await request.get("/api/visits", { params: { q } });
    expect((await response.json()).total, q).toBe(1);
  }
});

test("地图只返回符合筛选的全部点位，不受列表页码和每页条数影响", async ({ request, create, prefix }) => {
  const coords = { latitude: 31.23, longitude: 121.47 };
  const a = await create({ ...coords, intentLevel: 4, contactPhone: "400000" });
  const b = await create({ ...coords, intentLevel: 5 });
  await create({ ...coords, intentLevel: 1 });
  await create({ intentLevel: 5 });
  const response = await request.get("/api/visits", {
    params: { q: prefix, page: 2, pageSize: 1, intent: "4,5", view: "map" },
  });
  const { points } = await response.json();
  expect(points).toHaveLength(2);
  expect(points).toEqual(expect.arrayContaining([
    { id: a.id, shopName: a.shopName, lat: 31.23, lng: 121.47, intentLevel: 4, visitedAt: a.visitedAt },
    { id: b.id, shopName: b.shopName, lat: 31.23, lng: 121.47, intentLevel: 5, visitedAt: b.visitedAt },
  ]));
});

test("并发编辑时拒绝用过期表单覆盖已保存的记录", async ({ request, create }) => {
  const visit = await create();
  const url = "/api/visits/" + visit.id;
  const save = (notes: string) => request.patch(url, { data: { notes, expectedUpdatedAt: visit.updatedAt } });
  expect((await save("已确定周五回访")).ok()).toBe(true);
  expect((await save("过期备注")).status()).toBe(409);
  expect((await (await request.get(url)).json()).item.notes).toBe("已确定周五回访");
});

test("未上传的主图不能写进拜访记录", async ({ request, prefix }) => {
  const result = await request.post("/api/visits", { data: {
    shopName: prefix, intentLevel: 4,
    photos: [{ filename: "adcf4806-0aaa-4e73-bbba-17be1f134434.jpg", mimeType: "image/jpeg", size: 10 }],
  } });
  expect(result.status()).toBe(400);
});
