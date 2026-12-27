"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Expand, MapPinned, RefreshCw } from "lucide-react";
import { filterParams, withFilters, type VisitFilters } from "@/lib/visit-filters";
import { groupByLocation } from "@/lib/geo";
import MapOverview from "./MapOverview";
import Modal from "./Modal";
import styles from "./Workspace.module.css";

const empty = groupByLocation([]);

type Props = { filters: VisitFilters; total: number; showMap: boolean; pending: boolean };

export default function VisitMap({ filters, total, showMap, pending }: Props) {
  const router = useRouter();
  const [desktop, setDesktop] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; groups: ReturnType<typeof groupByLocation> | null }>();
  const visible = desktop || showMap || expanded;
  // 地图与排序和分页无关，翻页时复用上次的点位。
  const key = filterParams({ ...filters, view: "map", sort: "desc", page: 1 });
  const updating = pending || (total > 0 && !!result && result.key !== key);
  // 新点位返回前保留原来的画布，更新期间禁止操作过期图钉。
  const groups = total === 0 ? empty : result?.groups;

  useEffect(() => {
    const query = window.matchMedia("(min-width: 961px)");
    function sync() { setDesktop(query.matches); }
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!visible || total === 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    fetch("/api/visits?" + key, { signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!signal.aborted) setResult({ key, groups: groupByLocation(data.points) });
      })
      .catch(() => { if (!signal.aborted) setResult({ key, groups: null }); });
    return () => controller.abort();
  }, [visible, key, retry, total]);

  const title = (
    <h2><MapPinned size={20} />拜访地图
      {updating ? <span>更新中…</span> : groups && <span>{groups.size} 个点位</span>}
    </h2>
  );
  const map = groups === null ? (
    <div className="state">
      <p>点位加载失败</p>
      <button type="button" className="btn small" onClick={() => { setResult(undefined); setRetry((n) => n + 1); }}>
        <RefreshCw size={14} />重试
      </button>
    </div>
  ) : groups && visible ? (
    <MapOverview groups={groups} onSelect={(id) => router.push(withFilters("/visits/" + id, filters))} />
  ) : <div className={styles.placeholder}>正在加载点位…</div>;

  return (
    <section className={"panel " + styles.mapPanel} aria-label="拜访地图" aria-busy={updating} inert={updating}>
      <div className={styles.toolbar}>
        {title}
        {!!groups?.size && (
          <button type="button" className="icon-btn" aria-label="放大地图" title="放大地图" onClick={() => setExpanded(true)}>
            <Expand size={18} />
          </button>
        )}
      </div>
      {!expanded && map}
      {expanded && (
        <Modal title={"拜访地图 · " + groups?.size + " 个点位"} className={styles.expanded} onClose={() => setExpanded(false)}>
          {map}
        </Modal>
      )}
    </section>
  );
}
