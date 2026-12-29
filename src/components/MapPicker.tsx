"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Crosshair, LocateFixed, MapPin, RefreshCw, Search, X } from "lucide-react";
import { isValidLatLng, formatLatLng } from "@/lib/geo";
import { placeTitle, readLatLng, reverseGeocode, wgs84ToGcj02 } from "@/lib/tmap-client";
import type { MarkerLayer, Point } from "@/types/tmap";
import type { VisitDTO } from "@/types/visit";
import { useNearby } from "./useNearby";
import { useTencentMap } from "./useTencentMap";
import styles from "./Map.module.css";

const DEFAULT_CENTER = { lat: 39.984104, lng: 116.307503 };
const LOCATION_ICON = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="8" fill="#2563eb" stroke="white" stroke-width="2.5"/></svg>',
);

function getPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true, timeout: 10000, maximumAge: 30000,
    });
  });
}

function distance(meters: number) {
  return meters < 1000 ? Math.round(meters) + " 米" : (meters / 1000).toFixed(1) + " 公里";
}

interface Props {
  initial?: VisitDTO;
  suggestedAddress?: string;
  shopName: string;
  onShopName: (name: string) => void;
  onResolving: (busy: boolean) => void;
  disabled: boolean;
}

export default function MapPicker({ initial, suggestedAddress, shopName, onShopName, onResolving, disabled }: Props) {
  const [latitude, setLatitude] = useState(String(initial?.latitude ?? ""));
  const [longitude, setLongitude] = useState(String(initial?.longitude ?? ""));
  const [address, setAddress] = useState(initial?.address ?? suggestedAddress ?? "");
  const autoAddress = useRef(false);
  const addressEdits = useRef(0);
  const autoShop = useRef("");
  const [shopHint, setShopHint] = useState("");
  const [addressNote, setAddressNote] = useState("");
  const [locateNote, setLocateNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [manual, setManual] = useState(false);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [pickedFor, setPickedFor] = useState(shopName || undefined);
  const marker = useRef<MarkerLayer | null>(null);
  const blueDot = useRef<MarkerLayer | null>(null);
  const locateRequest = useRef<AbortController | null>(null);
  const addressRequest = useRef<AbortController | null>(null);

  const lat = Number(latitude);
  const lng = Number(longitude);
  const hasPoint = isValidLatLng(lat, lng);
  const invalid = !!(latitude.trim() || longitude.trim()) && !hasPoint;
  const { container, state, retry } = useTencentMap(hasPoint ? { lat, lng } : DEFAULT_CENTER, hasPoint ? 17 : 13);
  const ready = state.status === "ready" ? state.context : null;
  const inputVisible = state.status === "error" || manual;
  const nearby = useNearby(ready?.map ?? null, origin, shopName,
    !locating && shopName !== pickedFor);

  function cancelAddress() {
    addressRequest.current?.abort();
    onResolving(false);
    setAddressNote("");
  }

  function resetAutoAddress(hint = "") {
    if (hint || autoAddress.current) setAddress(hint);
    autoAddress.current = !!hint;
  }

  function cancelLocation() {
    locateRequest.current?.abort();
    setLocating(false);
  }

  function clearPoint() {
    cancelLocation();
    cancelAddress();
    nearby.reset();
    setLatitude("");
    setLongitude("");
    setPickedFor(undefined);
    setShopHint("");
    marker.current?.setGeometries([]);
  }

  // 只移动参考蓝点，永远不把浏览器定位自动写进门店坐标。
  async function locate() {
    if (!ready || disabled) return;
    cancelLocation();
    const { signal } = locateRequest.current = new AbortController();
    setLocating(true);
    setLocateNote("");
    try {
      const { coords } = await getPosition();
      if (signal.aborted) return;
      const current = await wgs84ToGcj02(coords.latitude, coords.longitude);
      if (signal.aborted) return;
      const position = new ready.sdk.LatLng(current.lat, current.lng);
      blueDot.current?.setGeometries([{ id: "me", styleId: "dot", position }]);
      ready.map.setCenter(position);
      ready.map.setZoom(17);
      setOrigin(current);
    } catch {
      if (!signal.aborted) setLocateNote("未获取到当前位置，可移动地图选点或手填地址。");
    } finally {
      if (!signal.aborted) setLocating(false);
    }
  }

  function fillShop(name: string) {
    autoShop.current = name;
    onShopName(name);
    setPickedFor(name);
    setShopHint(name);
  }

  // 只在选点之后店名没有被手动修改时接受异步结果。
  const latestShop = useRef(shopName);
  useEffect(() => { latestShop.current = shopName; }, [shopName]);

  async function pick(point: Point, title = "", hint?: string) {
    if (!ready || disabled) return;
    if (!isValidLatLng(point.lat, point.lng)) {
      setLocateNote("坐标超出有效范围，请重新选点。");
      return;
    }
    cancelLocation();
    cancelAddress();
    nearby.reset();
    setPickedFor(shopName);
    setShopHint("");
    if (title) fillShop(title);
    setLocateNote("");
    setLatitude(String(point.lat));
    setLongitude(String(point.lng));
    const position = new ready.sdk.LatLng(point.lat, point.lng);
    ready.map.setCenter(position);
    ready.map.setZoom(18);

    const { signal } = addressRequest.current = new AbortController();
    // 新位置不能沿用前一个点自动带出的地址，保留上次保存或手动填写的内容。
    resetAutoAddress(hint);
    onResolving(true);
    setAddressNote("正在获取门店地址…");
    const editAtStart = addressEdits.current;
    const result = await reverseGeocode(point.lat, point.lng, signal);
    if (signal.aborted) return;
    onResolving(false);
    if (!title && latestShop.current === shopName) {
      if (result.shopName) fillShop(result.shopName);
      else if (autoShop.current && shopName === autoShop.current) fillShop("");
    }
    // 手改地址只阻止地址回填。上面的店名仍能从同一个请求中取得。
    if (addressEdits.current !== editAtStart) return;
    if (result.ok) {
      autoAddress.current = true;
      setAddress(result.address);
      setAddressNote(!title && !result.shopName ? "附近没有匹配的门店，请核对店名。" : "");
    } else {
      setAddressNote((result.message || "地址解析失败") + "，请核对下方地址。");
    }
  }

  const onMapClick = useEffectEvent((value: unknown, poi?: unknown) => {
    const point = readLatLng(value);
    if (point) void pick(point, placeTitle(poi));
  });
  const autoLocate = useEffectEvent(() => { if (!initial && !hasPoint) void locate(); });

  useEffect(() => {
    if (!ready) return;
    const { sdk, map } = ready;
    marker.current = new sdk.MultiMarker({
      map, styles: { pin: new sdk.MarkerStyle({ width: 26, height: 34 }) }, geometries: [],
    });
    blueDot.current = new sdk.MultiMarker({
      map, geometries: [],
      styles: { dot: new sdk.MarkerStyle({
        width: 20, height: 20, src: LOCATION_ICON, anchor: { x: 10, y: 10 },
      }) },
    });
    map.on("click", (event) => onMapClick(event.latLng, event.poi));
    autoLocate();
    return () => {
      locateRequest.current?.abort();
      addressRequest.current?.abort();
      marker.current?.destroy?.();
      blueDot.current?.destroy?.();
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    marker.current?.setGeometries(hasPoint
      ? [{ id: "picked", styleId: "pin", position: new ready.sdk.LatLng(lat, lng) }]
      : []);
  }, [ready, lat, lng, hasPoint]);

  function changeManual(set: (value: string) => void, value: string) {
    cancelLocation();
    cancelAddress();
    setPickedFor(shopName);
    resetAutoAddress();
    set(value);
  }

  return (
    <div className={styles.picker}>
      {state.status === "error" ? (
        <div className={styles.fallback}>
          <div>
            <strong>地图暂不可用</strong>
            <p>可手填地址或坐标，留空也能保存。</p>
            <details><summary>查看原因</summary>{state.message}</details>
          </div>
          <button type="button" className="btn small" onClick={retry}><RefreshCw size={14} />重试</button>
        </div>
      ) : (
        <>
          <div className={styles.map}>
            <div ref={container} className={styles.canvas} />
            {state.status === "loading" && <div className={styles.message} role="status">地图加载中…</div>}
          </div>
          <div className={styles.tools}>
            <button className="btn small" type="button" onClick={locate} disabled={!ready || locating}>
              <LocateFixed size={16} />{locating ? "定位中…" : "定位当前位置"}
            </button>
            <button className="btn small" type="button" onClick={() => nearby.search()}
              disabled={!ready || locating || nearby.busy || shopName.trim().length < 2}>
              <Search size={16} />{nearby.busy ? "搜索中…" : "按店名搜周边"}
            </button>
            <button type="button" className="link-btn" aria-expanded={manual} onClick={() => setManual(!manual)}>
              {manual ? "收起坐标" : "手填坐标"}
            </button>
          </div>
          <p className="meta" aria-live="polite">{locateNote || "蓝点是当前位置，点击地图或搜索结果选定门店。"}</p>
          {nearby.note && <p role="status" className="notice">{nearby.note}</p>}
          {!!nearby.items.length && (
            <ul className={styles.candidates} aria-label="附近门店">
              {nearby.items.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => pick(p, p.title, p.address)}>
                    <strong>{p.title}</strong>
                    {p.distance != null && <span>{distance(p.distance)}</span>}
                    <p>{p.address || "暂无地址"}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className={styles.coordinates} hidden={!inputVisible}>
        <label>纬度<input name="latitude" className="field" inputMode="decimal" placeholder="如 31.2304"
          value={latitude} onChange={(e) => changeManual(setLatitude, e.target.value)} /></label>
        <label>经度<input name="longitude" className="field" inputMode="decimal" placeholder="如 121.4737"
          value={longitude} onChange={(e) => changeManual(setLongitude, e.target.value)} /></label>
      </div>
      {invalid && <p className="notice error">请填写成对的有效中国大陆经纬度，或同时清空。</p>}
      {(hasPoint || invalid) && (
        <div className={styles.point}>
          <Crosshair size={15} />
          <span>{hasPoint ? formatLatLng(lat, lng) + " · GCJ-02" : "坐标不完整"}</span>
          <button className="link-btn" type="button" onClick={clearPoint}><X size={14} />清除选点</button>
        </div>
      )}
      {shopHint && shopName === shopHint && (
        <p role="status" className={styles.shopHint}>已回填店名「{shopHint}」，请核对。</p>
      )}
      {addressNote && <p role="status" className="notice">{addressNote}</p>}
      <div>
        <label className="field-label" htmlFor="address">详细地址</label>
        <div className={styles.address}>
          <MapPin size={17} />
          <input id="address" name="address" maxLength={300} className="field"
            placeholder="选点后自动带出，也可手填" value={address}
            onChange={(event) => {
              addressEdits.current++;
              setAddressNote("");
              autoAddress.current = false;
              setAddress(event.target.value);
            }} />
        </div>
      </div>
    </div>
  );
}
