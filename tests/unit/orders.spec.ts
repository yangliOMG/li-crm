import { test, expect } from "@playwright/test";
import { formatMoney, remainingAmount, shiftDate, orderNumber } from "@/lib/order";
import { orderSchema } from "@/lib/order-input";

test("按分计算尾款，金额最多两位小数且拒绝科学计数法", () => {
  expect(remainingAmount("1999.99", "99.99")).toBe("1900.00");
  expect(remainingAmount("0.30", "0.10")).toBe("0.20");
  expect(remainingAmount("0.12", "0.17")).toBe("-0.05");
  expect(formatMoney("123400.05")).toBe("¥123,400.05");
  expect(orderNumber(23)).toBe("DD000023");
  const valid = { totalAmount: "1", prepaidAmount: 0, quantity: 1, products: [{ productionDate: "2028-02-29" }] };
  expect(orderSchema.safeParse(valid).success).toBe(true);
  for (const totalAmount of ["1e3", "9.999", "NaN", -100, "", "0", "10000000000", null]) {
    expect(orderSchema.safeParse({ ...valid, totalAmount }).success).toBe(false);
  }
});

test("按自然日移动排期，支持跨年、跨月和闰日", () => {
  expect(shiftDate("2026-12-28", 7)).toBe("2027-01-04");
  expect(shiftDate("2028-03-01", -1)).toBe("2028-02-29");
});
