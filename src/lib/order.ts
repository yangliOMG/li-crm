import { DAY_MS } from "@/lib/visit-time";

export const ACCEPTED = 5;
export const MAX_PRODUCTS = 1000;
export const MONEY = /^\d{1,10}(?:\.\d{1,2})?$/;
export const SCHEDULE_DAYS = 7;

export function orderNumber(id: number) {
  return "DD" + String(id).padStart(6, "0");
}

export function parseOrderId(value: string) {
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return id > 0 && id <= 2147483647 ? id : null;
}

// 先转成整数分再相减，避免用浮点数直接计算尾款。
function cents(amount: string) {
  const [integer, fraction = ""] = amount.split(".");
  return Number(integer) * 100 + Number(fraction.padEnd(2, "0"));
}

export function remainingAmount(total: string, prepaid: string) {
  return ((cents(total) - cents(prepaid)) / 100).toFixed(2);
}

const yuan = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatMoney(amount: string) {
  return "¥" + yuan.format(Number(amount));
}

// 生产日期是日历上的自然日。读写 PostgreSQL DATE 时始终用 UTC 零点。
export function productionDay(date: string) {
  return new Date(date + "T00:00:00.000Z");
}

export function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number) {
  return dateKey(new Date(productionDay(date).getTime() + days * DAY_MS));
}

export function productLabel(position: number, name?: string | null) {
  return name || "产品 " + position;
}
