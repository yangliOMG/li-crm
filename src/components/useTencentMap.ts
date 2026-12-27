"use client";

import { useEffect, useRef, useState } from "react";
import { loadTMap } from "@/lib/tmap-client";
import type { Point, TencentMap, TencentSDK } from "@/types/tmap";

interface MapContext { sdk: TencentSDK; map: TencentMap }
type State =
  | { status: "loading" }
  | { status: "ready"; context: MapContext }
  | { status: "error"; message: string };

export function useTencentMap(center: Point, zoom: number) {
  const container = useRef<HTMLDivElement>(null);
  const initial = useRef({ center, zoom });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let map: TencentMap | undefined;
    let cancelled = false;
    loadTMap().then((sdk) => {
      if (cancelled || !container.current) return;
      const { center, zoom } = initial.current;
      map = new sdk.Map(container.current, { center: new sdk.LatLng(center.lat, center.lng), zoom });
      setState({ status: "ready", context: { map, sdk } });
    }).catch((error: unknown) => {
      if (!cancelled) setState({
        status: "error",
        message: error instanceof Error ? error.message : "请检查网络后重试。",
      });
    });
    return () => {
      cancelled = true;
      map?.destroy?.();
    };
  }, [attempt]);

  return {
    container, state,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((n) => n + 1);
    },
  };
}
