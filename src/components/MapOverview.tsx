"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { MapPinOff, RefreshCw } from "lucide-react";
import { formatDateTime, type OverviewPoint } from "@/types/visit";
import { getIntent, type IntentTone } from "@/lib/intent";
import IntentBadge from "./IntentBadge";
import Modal from "./Modal";
import { useTencentMap } from "./useTencentMap";
import styles from "./Map.module.css";

interface MapOverviewProps {
  groups: Map<string, OverviewPoint[]>;
  onSelect?: (id: string) => void;
}

export default function MapOverview(props: MapOverviewProps) {
  const center = props.groups.values().next().value?.[0];
  if (!center) {
    return (
      <div className={styles.map}>
        <div className={styles.message}>
          <MapPinOff size={30} strokeWidth={1.7} />
          <strong>暂无可显示的点位</strong>
          <p>选定门店位置后，拜访记录会出现在这里。</p>
        </div>
      </div>
    );
  }
  return <PointsMap {...props} center={center} />;
}

const colors: Record<IntentTone, string> = {
  stone: "#647570", slate: "#4f7bce", amber: "#dc950c", orange: "#ed6332", emerald: "#099566",
};

function pinImage(fill: string, grouped: boolean) {
  const symbol = grouped
    ? '<path d="M9 12h12v9H9zM12 9h12v9" fill="none" stroke="white" stroke-width="2"/>'
    : '<circle cx="15" cy="15" r="5" fill="white"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="39" viewBox="0 0 30 39">
    <path d="M15 37C12 33 1 23 1 15a14 14 0 0 1 28 0c0 8-11 18-14 22Z" stroke="white" stroke-width="2" fill="${fill}"/>${symbol}</svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function PointsMap({ groups, onSelect, center }: MapOverviewProps & { center: OverviewPoint }) {
  const { container, state, retry } = useTencentMap(center, 16);
  const [choices, setChoices] = useState<OverviewPoint[]>([]);
  const select = useEffectEvent((group: OverviewPoint[]) => {
    if (!onSelect) return;
    if (group.length === 1) onSelect(group[0].id);
    else setChoices(group);
  });

  useEffect(() => {
    if (state.status !== "ready") return;
    const { map, sdk } = state.context;
    const pins: Record<string, object> = {};
    const geometries = Array.from(groups, ([id, group]) => {
      const point = group[0];
      const tone = getIntent(point.intentLevel).tone;
      const grouped = group.length > 1;
      const styleId = grouped ? "group" : tone;
      pins[styleId] ??= new sdk.MarkerStyle({
        width: 30, height: 39, anchor: { x: 15, y: 38 },
        src: pinImage(grouped ? "#125b4d" : colors[tone], grouped),
      });
      return { id, styleId, position: new sdk.LatLng(point.lat, point.lng), properties: { title: point.shopName } };
    });
    const marker = new sdk.MultiMarker({ map, styles: pins, geometries });
    marker.on("click", ({ geometry }) => {
      const group = groups.get(geometry?.id);
      if (group) select(group);
    });

    if (geometries.length === 1) {
      map.setCenter(geometries[0].position);
      map.setZoom(16);
    } else {
      const bounds = new sdk.LatLngBounds();
      for (const pin of geometries) bounds.extend(pin.position);
      // 右侧缩放控件占约 70px，另留出半个图钉的宽度。
      map.fitBounds(bounds, { padding: 88 });
    }
    return () => marker.destroy?.();
  }, [groups, state]);

  return (
    <div className={styles.map}>
      <div ref={container} className={styles.canvas} />
      {choices.length > 0 && (
        <Modal title={"此处有 " + choices.length + " 条拜访记录"} onClose={() => setChoices([])}>
          <ul className={styles.samePlace}>
            {choices.map((choice) => (
              <li key={choice.id}>
                <button type="button" onClick={() => onSelect?.(choice.id)}>
                  <span><strong>{choice.shopName}</strong>
                    <time dateTime={choice.visitedAt}>{formatDateTime(choice.visitedAt)}</time>
                  </span>
                  <IntentBadge level={choice.intentLevel} />
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {state.status === "loading" && <div role="status" className={styles.message}>地图加载中…</div>}
      {state.status === "error" && (
        <div className={styles.message}>
          <MapPinOff size={30} strokeWidth={1.7} />
          <strong>地图暂不可用</strong>
          <p>{state.message}</p>
          <button type="button" className="btn small" onClick={retry}><RefreshCw size={14} />重新加载</button>
        </div>
      )}
    </div>
  );
}
