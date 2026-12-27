import { expect, test } from "@playwright/test";
import { isKeyConfigured } from "@/lib/tmap-proxy";
import { searchNearbyPlaces, wgs84ToGcj02 } from "@/lib/tmap-client";

test("示例配置里的占位文字不能启动 SDK", () => {
  const before = process.env.TMAP_KEY;
  try {
    process.env.TMAP_KEY = "在这里填入你自己的key";
    expect(isKeyConfigured()).toBe(false);
    process.env.TMAP_KEY = "  Apply for your own key  ";
    expect(isKeyConfigured()).toBe(false);
    process.env.TMAP_KEY = "valid-configuration";
    expect(isKeyConfigured()).toBe(true);
  } finally {
    if (before === undefined) delete process.env.TMAP_KEY;
    else process.env.TMAP_KEY = before;
  }
});

test("转换结果缺少经度时回退到原始参考点", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => Response.json({ status: 0, locations: [{ lat: 31.01 }] });
    expect(await wgs84ToGcj02(31, 121)).toEqual({ lat: 31, lng: 121 });
  } finally {
    global.fetch = original;
  }
});

test("周边结果过滤无效点，未知距离不能显示为零米", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => Response.json({
      status: 0,
      data: [
        { id: "1", title: "甲", location: { lat: null, lng: 120 } },
        { id: "2", title: "乙", location: { lat: 32, lng: 120 }, _distance: null },
      ],
    });
    const result = await searchNearbyPlaces("超市", { lat: 32, lng: 120 });
    expect(result.items).toMatchObject([{ title: "乙", distance: null }]);
  } finally {
    global.fetch = original;
  }
});
