"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readLatLng, searchNearbyPlaces, type PlaceCandidate } from "@/lib/tmap-client";
import type { Point, TencentMap } from "@/types/tmap";

// 同一组取消信号覆盖防抖和请求，手动搜索、选点或切换关键词都会作废前一次搜索。
export function useNearby(map: TencentMap | null, origin: Point | null, shopName: string, auto: boolean) {
  const keyword = shopName.trim();
  const [items, setItems] = useState<PlaceCandidate[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    request.current?.abort();
    setItems([]);
    setNote("");
    setBusy(false);
  }, []);

  const search = useCallback((delay = 0) => {
    reset();
    if (!map || keyword.length < 2) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const timer = setTimeout(async () => {
      const center = origin ?? readLatLng(map.getCenter());
      if (!center) return setNote("请先定位或选择搜索中心");
      setBusy(true);
      const result = await searchNearbyPlaces(keyword, center, 2000, signal);
      if (signal.aborted) return;
      setBusy(false);
      setItems(result.items);
      if (!result.ok) setNote(result.message || "搜索失败");
      else if (!result.items.length) setNote("周边 2 公里内未找到匹配门店，可直接在地图上选点。");
    }, delay);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  }, [keyword, origin, map, reset]);

  useEffect(() => {
    if (auto) search(700);
    else reset();
    return () => request.current?.abort();
  }, [auto, reset, search]);

  return { items, note, busy, search, reset };
}
