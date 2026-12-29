import { test, expect } from "@playwright/test";
import { parseAssistantResult } from "@/lib/assistant/draft";
import { MAX_PRODUCTS } from "@/lib/order";

function result(reply: unknown) {
  return parseAssistantResult(JSON.stringify(reply));
}

test("只把模型提供的联系人、店铺和意愿传给核对表单，空值留给用户填写", () => {
  const draft = {
    shopName: "星河球馆", contactName: "王老板", contactPhone: "013800138000",
    address: "人民路 18 号", category: "运动", salesperson: "张三", notes: "客户问多少钱", intentLevel: 4,
  };
  expect(result({ intent: "visit", draft })).toEqual({ intent: "visit", draft });
  expect(result({ intent: "visit", draft: { shopName: "  星河球馆  ", contactName: null, intentLevel: null } }))
    .toEqual({ intent: "visit", draft: { shopName: "星河球馆" } });
  expect(result({ intent: "visit" })).toEqual({ intent: "visit", draft: {} });
});

test("草稿类型由模型的 intent 决定，附带的其他字段不会让陌拜变成订单", () => {
  const draft = { shopName: "星河球馆", intentLevel: 5, order: { totalAmount: "800" } };
  expect(result({ intent: "visit", draft })).toEqual({ intent: "visit", draft: { shopName: "星河球馆" } });
  expect(result({ intent: "unsupported", draft })).toEqual({ intent: "unsupported" });
  expect(result({ intent: "order", draft: null })).toEqual({
    intent: "order", draft: { intentLevel: 5, order: { dates: [] } },
  });
});

test("订单保留零预付款、金额精度、三类备注和逐件排期的空位", () => {
  const order = {
    totalAmount: "3200.50", prepaidAmount: 0, quantity: 3, dates: [null, "2028-02-29", null],
    salesNotes: "老客户", productionNotes: "加急", afterSalesNotes: "保修一年",
  };
  expect(result({ intent: "order", draft: { shopName: "青柠书店", order } })).toEqual({
    intent: "order", draft: { shopName: "青柠书店", intentLevel: 5, order: {
      ...order, prepaidAmount: "0", dates: ["", "2028-02-29", ""],
    } },
  });
  expect(result({ intent: "order", draft: { order: { quantity: null, dates: [null, "2027-01-03"] } } }))
    .toEqual({ intent: "order", draft: { intentLevel: 5, order: { dates: ["", "2027-01-03"] } } });
});

test("结构或字段值错误的回复不能生成草稿，也不能冒充模型拒绝", () => {
  for (const order of [
    { quantity: 0 }, { quantity: 2.5 }, { quantity: MAX_PRODUCTS + 1 },
    { totalAmount: "-1" }, { prepaidAmount: "0.001" }, { totalAmount: "1e5" },
    { dates: ["2027-02-29"] }, { dates: ["0000-01-01"] }, { dates: Array(MAX_PRODUCTS + 1).fill(null) },
    { action: "deliver" },
  ]) {
    expect(() => result({ intent: "order", draft: { order } })).toThrow(/在线模型/);
  }
  expect(() => result({ intent: "delete" })).toThrow(/在线模型/);
  expect(() => result({ intent: "visit", draft: { intentLevel: 6 } })).toThrow(/在线模型/);
  expect(() => result({ intent: "visit", draft: { shopName: "长".repeat(121) } })).toThrow(/在线模型/);
  expect(() => parseAssistantResult("not JSON")).toThrow(/在线模型/);
});

test("排期超过模型声明的件数时提示核对，避免悄悄丢失排期", () => {
  const order = { quantity: 1, dates: ["2027-01-03", "2027-01-05"] };
  expect(() => result({ intent: "order", draft: { order } })).toThrow(/排期多于产品数量/);
});
