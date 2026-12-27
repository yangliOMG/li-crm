import type { OverviewPoint } from "@/types/visit";

/**
 * 坐标工具。
 *
 * 约定：全系统统一使用 GCJ-02（火星坐标），与腾讯地图、高德地图一致。
 * 浏览器 navigator.geolocation 返回的是 WGS-84，腾讯地图 SDK 在国内会做转换，
 * 因此定位结果必须经过 SDK 或逆地理编码后再落库，不能直接存原始 WGS-84。
 */

/** 中国大陆粗略经纬度范围，用于拦截明显的脏数据 */
const BOUNDS = {
  minLat: 3.86,
  maxLat: 53.55,
  minLng: 73.66,
  maxLng: 135.05,
};

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat) return false;
  if (lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return false;
  return true;
}

/** 保留 7 位小数，约 1 厘米精度，避免浮点噪声入库 */
export function roundCoord(value: number): number {
  return Math.round(value * 1e7) / 1e7;
}

export function formatLatLng(lat: number, lng: number): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

// 复访共享一个图钉，列表顺序沿用接口返回的拜访时间倒序。
export function groupByLocation(points: OverviewPoint[]) {
  const groups = new Map<string, OverviewPoint[]>();
  for (const point of points) {
    const key = point.lat + "," + point.lng;
    const group = groups.get(key);
    if (group) group.push(point);
    else groups.set(key, [point]);
  }
  return groups;
}
