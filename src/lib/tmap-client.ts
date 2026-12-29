import { isValidLatLng } from "@/lib/geo";
import type { Point, TencentSDK } from "@/types/tmap";

declare global {
  interface Window {
    TMap?: TencentSDK;
    _TMapSecurityConfig?: { serviceHost: string };
  }
}

const SDK_BASE = "https://map.qq.com/api/gljs?v=1.exp&libraries=service";
export const TMAP_KEY_MISSING_MESSAGE =
  "请在 .env 中填写腾讯地图 TMAP_KEY 并重启服务。";

let pending: Promise<TencentSDK> | null = null;

// 探测和脚本加载共用同一个 Promise，Strict Mode 重挂载时也只初始化一次。
export async function loadTMap(): Promise<TencentSDK> {
  if (typeof window === "undefined") throw new Error("地图仅可在浏览器加载");
  if (window.TMap) return window.TMap;
  if (!pending) {
    pending = initSDK().catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

async function initSDK(): Promise<TencentSDK> {
  const config = await fetch("/api/tmap-config", { cache: "no-store", signal: AbortSignal.timeout(6000) })
    .catch(() => null);
  if (!config?.ok) throw new Error("无法连接地图服务，请检查网络后重试。");
  if (!(await config.json()).configured) throw new Error(TMAP_KEY_MISSING_MESSAGE);

  const key = process.env.NEXT_PUBLIC_TMAP_KEY?.trim();
  const direct = process.env.NEXT_PUBLIC_TMAP_MODE === "key" && key;
  if (!direct) {
    window._TMapSecurityConfig = { serviceHost: window.location.origin + "/api/tmap-service" };
  }
  return new Promise<TencentSDK>((resolve, reject) => {
    const script = document.createElement("script");
    function fail() {
      clearTimeout(timer);
      script.remove();
      reject(new Error("地图加载失败，请检查网络后重试。"));
    }
    const timer = setTimeout(fail, 12000);
    script.src = direct ? SDK_BASE + "&key=" + encodeURIComponent(key) : SDK_BASE;
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      if (window.TMap) resolve(window.TMap);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
}

export function readLatLng(value: unknown): Point | null {
  if (!value || typeof value !== "object") return null;
  const point = value as Partial<Point & { getLat(): number; getLng(): number }>;
  const lat = typeof point.getLat === "function" ? point.getLat() : point.lat;
  const lng = typeof point.getLng === "function" ? point.getLng() : point.lng;
  return typeof lat === "number" && typeof lng === "number" &&
    Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/**
 * 浏览器定位给的是 WGS-84，腾讯地图用 GCJ-02，直接落库会有几十到几百米偏移。
 * 这里走本工程自己的代理调用腾讯「坐标转换」WebService（type=1 即 WGS84 → GCJ02）。
 * 失败时原样返回，界面仍可手动拖点修正。
 */
export async function wgs84ToGcj02(
  lat: number,
  lng: number,
): Promise<{ lat: number; lng: number }> {
  try {
    const res = await fetch(
      `/api/tmap-service/service/coord/v1/translate?type=1&locations=${lat},${lng}`,
      { signal: AbortSignal.timeout(8000) },
    );
    const data = await res.json();
    const point = readLatLng(data?.locations?.[0]);
    if (res.ok && data?.status === 0 && point) return point;
  } catch {
    // 转换失败时回退到原始坐标
  }
  return { lat, lng };
}

/**
 * 腾讯 WebService 常见错误码 → 给人看的可执行提示。
 *
 * 重点是 199：key 只勾了 JavaScript API GL、没勾 WebService API 时，
 * 底图能显示但逆地理编码 / POI 搜索 / 坐标转换全部被拒。这是最容易踩的坑，
 * 直接把「去控制台勾哪个产品」写进提示里。
 */
function describeTencentError(status: number, message?: string): string {
  switch (status) {
    case 199:
      return "key 未开启 WebService API。请到 lbs.qq.com 控制台 → 该 key → 启用产品，勾选「WebService API」后保存";
    case 120:
      return "此 key 每秒请求量已达上限，请稍后再试";
    case 121:
      return "此 key 今日调用量已达上限";
    case 110:
      return "请求来源未被授权（Referer 白名单限制）";
    case 311:
      return "key 格式错误，请检查 .env 的 TMAP_KEY 是否有多余空格或引号";
    default:
      return message ? `${message}（错误码 ${status}）` : `腾讯接口返回错误码 ${status}`;
  }
}

export interface PlaceCandidate {
  id: string;
  title: string;
  address: string;
  lat: number;
  lng: number;
  category: string;
  /** 距搜索中心的距离（米），腾讯未返回时为 null */
  distance: number | null;
}

export interface PlaceSearchResult {
  ok: boolean;
  items: PlaceCandidate[];
  message?: string;
}

/**
 * 以某个中心点为圆心做周边 POI 搜索（腾讯 place/v1/search，boundary=nearby）。
 *
 * 走本工程自己的代理，前端不出现 key。陌拜场景业务员就站在店门口，
 * 用当前位置做中心搜店名，命中的基本就是眼前这家。
 */
export async function searchNearbyPlaces(
  keyword: string,
  center: { lat: number; lng: number },
  radius = 2000,
  signal?: AbortSignal,
): Promise<PlaceSearchResult> {
  const query = new URLSearchParams({
    keyword,
    boundary: `nearby(${center.lat},${center.lng},${radius})`,
    orderby: "_distance",
    page_size: "8",
  });

  try {
    const res = await fetch(
      `/api/tmap-service/service/place/v1/search?${query.toString()}`,
      { cache: "no-store", signal },
    );

    if (!res.ok) {
      return {
        ok: false,
        items: [],
        message:
          res.status === 503
            ? "未配置腾讯地图 key，无法搜索"
            : `搜索请求失败（HTTP ${res.status}）`,
      };
    }

    const data = await res.json();
    if (data?.status !== 0) {
      return {
        ok: false,
        items: [],
        message: `搜索失败：${describeTencentError(Number(data?.status), data?.message)}`,
      };
    }

    const items: PlaceCandidate[] = [];
    for (const raw of Array.isArray(data?.data) ? data.data : []) {
      const lat = Number(raw?.location?.lat);
      const lng = Number(raw?.location?.lng);
      if (!isValidLatLng(lat, lng)) continue;
      const distance = raw?._distance == null ? NaN : Number(raw._distance);
      items.push({
        id: String(raw?.id ?? `${lat},${lng}`),
        title: placeTitle(raw) || keyword.slice(0, 120),
        address: typeof raw?.address === "string" ? raw.address.trim().slice(0, 300) : "",
        lat,
        lng,
        category: typeof raw?.category === "string" ? raw.category : "",
        distance: Number.isFinite(distance) ? distance : null,
      });
    }

    return { ok: true, items };
  } catch {
    return { ok: false, items: [], message: "搜索请求异常，请检查网络" };
  }
}

export function placeTitle(poi: unknown): string {
  if (!poi || typeof poi !== "object") return "";
  const { title, name } = poi as { title?: unknown; name?: unknown };
  const label = typeof title === "string" && title.trim() ? title : name;
  return typeof label === "string" ? label.trim().slice(0, 120) : "";
}

// 腾讯返回多个周边地点。明确点击的门店优先，裸坐标只参考附近的 POI。
function closestPlace(value: unknown) {
  if (!Array.isArray(value)) return "";
  let best = "";
  let distance = Infinity;
  for (const poi of value) {
    const title = placeTitle(poi);
    if (!title) continue;
    const meters = poi?._distance == null ? Infinity : Number(poi._distance);
    if (Number.isNaN(meters) || meters < 0 || (Number.isFinite(meters) && meters > 100)) continue;
    if (!best || meters < distance) {
      distance = meters;
      best = title;
    }
  }
  return best;
}

export interface ReverseGeocodeResult {
  ok: boolean;
  address: string;
  shopName?: string;
  message?: string;
}

/**
 * 逆地理编码：坐标 → 详细地址（腾讯 geocoder/v1）。
 *
 * 不走 SDK 的 TMap.service.Geocoder，而是自己经代理发请求——这样能拿到
 * 腾讯的 status 错误码，在 key 未开启 WebService API 时给出明确提示，
 * 而不是像 SDK 那样静默失败、让人以为"地址没带出来是偶发"。
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<ReverseGeocodeResult> {
  try {
    const res = await fetch(
      `/api/tmap-service/service/geocoder/v1/?location=${lat},${lng}&get_poi=1`,
      { cache: "no-store", signal },
    );

    if (!res.ok) {
      return {
        ok: false,
        address: "",
        message:
          res.status === 503
            ? "未配置腾讯地图 key，无法解析地址"
            : `地址解析失败（HTTP ${res.status}）`,
      };
    }

    const data = await res.json();
    if (data?.status !== 0) {
      return {
        ok: false,
        address: "",
        message: `地址解析失败：${describeTencentError(Number(data?.status), data?.message)}`,
      };
    }

    const address = data?.result?.address;
    const shopName = closestPlace(data?.result?.pois);
    if (typeof address !== "string" || !address.trim()) {
      return { ok: false, address: "", shopName, message: "未匹配到详细地址" };
    }
    return { ok: true, address: address.trim().slice(0, 300), shopName };
  } catch {
    return { ok: false, address: "", message: "地址解析请求异常，请检查网络" };
  }
}
