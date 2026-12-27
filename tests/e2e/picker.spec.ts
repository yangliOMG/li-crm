import { test, expect } from "./fixtures";

// 只替代外部地图 SDK，仍然操作真实表单、浏览器请求及选点回调。
test.beforeEach(async ({ page }) => {
  await page.route("**/api/tmap-config", (route) => route.fulfill({ json: { configured: true } }));
  await page.route("https://map.qq.com/api/gljs**", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `
      class LatLng { constructor(lat,lng){ this.lat=lat; this.lng=lng; } }
      let instances = 0;
      window.TMap = {
        LatLng, MarkerStyle: class {}, LatLngBounds: class { extend(){} },
        MultiMarker: class {
          constructor({map, geometries}) { this.map=map; this.geometries=geometries; this.pins=[]; }
          destroy() { for (const pin of this.pins) pin.remove(); }
          setGeometries(items){ this.geometries=items; }
          on(event, handler){
            if(event!=="click") return;
            for (const geometry of this.geometries) {
              const pin = document.createElement("button");
              pin.textContent = "图钉" + geometry.id;
              pin.onclick = () => handler({geometry});
              this.pins.push(pin);
              this.map.el.appendChild(pin);
            }
          }
        },
        Map: class {
          constructor(el){ this.el=el; el.dataset.mapInstance = ++instances; }
          fitBounds(_, options) { this.el.dataset.padding = options.padding; }
          setCenter(){} setZoom(){} getCenter(){return new LatLng(31,121);}
          on(event, handler){
            if(event!=="click") return;
            for (const lat of [30,31,32]) {
              const point=document.createElement("button");
              point.type="button";
              point.textContent="选点"+lat;
              point.onclick=()=>handler({latLng:new LatLng(lat, 121)});
              this.el.appendChild(point);
            }
          }
        }
      };
    `,
  }));
});

test("迟到的地址查询不会覆盖新选点或用户手填的内容", async ({ page }) => {
  let release!: () => void;
  const delay = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/tmap-service/service/geocoder/**", async (route) => {
    const lat = new URL(route.request().url()).searchParams.get("location")?.split(",")[0];
    if (lat === "30") await delay;
    await route.fulfill({ json: { status: 0, result: { address: "地址" + lat } } });
  });
  await page.goto("/visits/new");
  const address = page.getByLabel("详细地址");
  const first = page.waitForRequest(/location=30/);
  await page.getByText("选点30").click();
  await first;
  await page.getByText("选点31").click();
  await expect(address).toHaveValue("地址31");
  release();
  // 让先发出的慢请求有机会完成。
  await page.waitForTimeout(200);
  expect(await address.inputValue()).toBe("地址31");
  await expect(page.getByText(/31.000000, 121.000000/)).toBeVisible();
  await page.getByRole("button", { name: "清除选点" }).click();
  await expect(page.getByText(/31.000000, 121.000000/)).toHaveCount(0);
});

test("手改地址后不再被进行中的自动回填覆盖", async ({ page }) => {
  let release!: () => void;
  const delay = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/tmap-service/service/geocoder/**", async (route) => {
    await delay;
    await route.fulfill({ json: { status: 0, result: { address: "自动识别地址" } } });
  });
  await page.goto("/visits/new");
  const request = page.waitForRequest(/location=32/);
  await page.getByText("选点32").click();
  await request;
  const address = page.getByLabel("详细地址");
  await address.fill("手填商铺 3 号");
  release();
  await page.waitForTimeout(200);
  expect(await address.inputValue()).toBe("手填商铺 3 号");
});

test("同一坐标的多条记录都可从图钉进入", async ({ page, create }) => {
  const point = { latitude: 30.22, longitude: 120.16 };
  const first = await create({ ...point, shopName: "甲店" });
  const second = await create({ ...point, shopName: "乙店" });
  await page.goto("/");
  await page.getByRole("button", { name: /图钉/ }).first().click();
  const choices = page.getByRole("dialog");
  await expect(choices.getByText(first.shopName)).toBeVisible();
  await choices.getByText(second.shopName).click();
  await expect(page.getByRole("heading", { name: second.shopName })).toBeVisible();
});

test("桌面短窗口选点时不遮挡地址框，保存入口可见", async ({ page, create }, info) => {
  const visit = await create({ latitude: 30.22, longitude: 120.16, contactPhone: "400-000-0000" });
  await page.setViewportSize({width: 1280, height: 756});
  await page.goto("/visits/" + visit.id + "/edit");
  await expect(page.getByText("选点30")).toBeVisible();
  await expect(page.getByRole("button", { name: "保存修改" })).toBeInViewport();
  if (process.env.CRM_SCREENSHOTS) await page.screenshot({ path: info.outputPath("short-edit.png") });
  const address = page.getByLabel("详细地址");
  await expect(address).toBeInViewport();
  expect(await address.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return document.elementFromPoint(left + width/2, top + height/2) === element;
  })).toBe(true);
});

test("新位置解析失败时不沿用上一次自动识别的地址", async ({ page }) => {
  await page.route("**/api/tmap-service/service/geocoder/**", async (route) => {
    const first = route.request().url().includes("location=30");
    await route.fulfill({ json: first
      ? { status: 0, result: { address: "前一次选点的地址" } }
      : { status: 121, message: "配额用完" } });
  });
  await page.goto("/visits/new");
  const address = page.getByLabel("详细地址");
  await page.getByText("选点30").click();
  await expect(address).toHaveValue("前一次选点的地址");
  await page.getByText("选点31").click();
  await expect(page.getByText(/今日调用量已达上限/)).toBeVisible();
  await expect(address).toHaveValue("");
  await address.fill("手填的具体楼层");
  await page.getByText("选点32").click();
  await expect(page.getByText(/32.000000, 121.000000/)).toBeVisible();
  await expect(address).toHaveValue("手填的具体楼层");
});

test("手机从图钉进入详情后返回仍停在地图，刷新也保留视图与筛选", async ({ page, create, prefix }) => {
  const visit = await create({ latitude: 30.22, longitude: 120.16 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?q=" + encodeURIComponent(prefix));
  await page.getByRole("button", { name: "地图", exact: true }).click();
  await page.getByRole("button", { name: /图钉/ }).click();
  await expect(page.getByRole("heading", { name: visit.shopName })).toBeVisible();
  await page.getByRole("link", { name: "返回地图" }).click();
  const mapView = page.getByRole("button", { name: "地图", exact: true });
  await expect(mapView).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(mapView).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("searchbox")).toHaveValue(prefix);
  await page.getByRole("button", { name: "列表", exact: true }).click();
  await expect(page.getByText(visit.shopName)).toBeVisible();
});

test("切换意愿筛选只刷新图钉，避免重新创建腾讯地图实例", async ({ page, create, prefix }) => {
  await create({ latitude: 30.22, longitude: 120.16, intentLevel: 4 });
  await create({ latitude: 30.22, longitude: 120.16, intentLevel: 3 });
  await page.goto("/?q=" + encodeURIComponent(prefix));
  const canvas = page.locator("[data-map-instance]");
  await expect(canvas).toHaveAttribute("data-map-instance", "1");
  await page.getByRole("button", { name: /比较有意向/ }).click();
  await expect(page.getByRole("heading", { name: /拜访地图 1 个点位/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /图钉/ })).toHaveCount(1);
  expect(await canvas.getAttribute("data-map-instance")).toBe("1");
});

test("多点地图为缩放控件和图钉留出边距，同址复访只算一个点位", async ({ page, create, prefix }) => {
  await create({ latitude: 30.22, longitude: 120.16 });
  await create({ latitude: 30.22, longitude: 120.16 });
  await create({ latitude: 30.24, longitude: 120.26 });
  await page.goto("/?q=" + encodeURIComponent(prefix));
  await expect(page.getByRole("button", { name: /图钉/ })).toHaveCount(2);
  const padding = await page.locator("[data-map-instance]").getAttribute("data-padding");
  expect.soft(Number(padding)).toBeGreaterThanOrEqual(85);
  await expect(page.getByRole("heading", { name: /拜访地图 2 个点位/ })).toBeVisible();
  await page.getByRole("button", { name: "放大地图" }).click();
  await expect(page.getByRole("dialog", { name: /2 个点位/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
