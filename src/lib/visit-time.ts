// 业务日期统一使用北京时间，避免数据库、服务端和浏览器时区不同导致跨天。
export const DAY_MS = 86_400_000;

export function toDatetimeLocal(iso?: string): string {
  const time = iso ? Date.parse(iso) : Date.now();
  if (!Number.isFinite(time)) return "";
  return new Date(time + 8 * 3_600_000).toISOString().slice(0, 16);
}

export function formatDateTime(iso: string): string {
  return toDatetimeLocal(iso).replace("T", " ") || iso;
}

export function startOfDay(day: string) {
  return new Date(day + "T00:00:00+08:00");
}

export function dayString(date: Date) {
  return toDatetimeLocal(date.toISOString()).slice(0, 10);
}
