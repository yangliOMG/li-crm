"use client";

import {
  useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode,
} from "react";
import {
  ArrowDownWideNarrow, ArrowUpWideNarrow, CalendarDays, ChartNoAxesCombined,
  ChevronDown, ChevronRight, CircleX, List, Map as MapIcon, Search, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  EMPTY_FILTERS, recentDates, withFilters, type VisitFilters,
} from "@/lib/visit-filters";
import type { visitStats } from "@/lib/visit-query";
import { INTENT_LEVELS } from "@/lib/intent";
import Modal from "./Modal";
import VisitMap from "./VisitMap";
import styles from "./Workspace.module.css";

type DateRange = Pick<VisitFilters, "from" | "to">;
type Stats = Awaited<ReturnType<typeof visitStats>>;

function DateFilter({ value, today, onApply }: {
  value: DateRange; today: string; onApply: (range: DateRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<DateRange>(value);
  const error = range.from && range.to && range.from > range.to;
  const active = value.from || value.to;
  const label = !active ? "全部日期" : value.from === value.to
    ? value.from : (value.from || "最早") + " 至 " + (value.to || "至今");
  function apply(next: DateRange) {
    onApply(next);
    setOpen(false);
  }
  return (
    <>
      <button type="button" className={styles.dateBtn} aria-label={"拜访日期，" + label}
        aria-haspopup="dialog" data-active={!!active} onClick={() => {
          setRange({ from: value.from, to: value.to });
          setOpen(true);
        }}>
        <CalendarDays size={17} /><span>{label}</span><ChevronDown size={15} />
      </button>
      {open && (
        <Modal title="筛选拜访日期" onClose={() => setOpen(false)}>
          <div className="flex flex-wrap gap-2 mb-4">
            {[1, 7, 30].map((days) => (
              <button type="button" key={days} className="btn small" onClick={() => apply(recentDates(today, days))}>
                {days === 1 ? "今天" : "近 " + days + " 天"}
              </button>
            ))}
          </div>
          <div className={styles.dates}>
            <label>开始日期<input type="date" className="field" value={range.from}
              onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
            <label>结束日期<input type="date" className="field" value={range.to}
              onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          </div>
          {error && <p role="alert" className="notice error mt-3">结束日期不能早于开始日期</p>}
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => apply({ from: "", to: "" })}>不限日期</button>
            <button type="button" className="btn primary" disabled={!!error} onClick={() => apply(range)}>应用</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Overview({ stats, onFilter }: { stats: Stats; onFilter: (next: VisitFilters) => void }) {
  const options = [
    { label: "累计拜访", value: stats.total, filter: {} },
    { label: "今日拜访", value: stats.todayCount, filter: recentDates(stats.today, 1) },
    { label: "近 7 天", value: stats.weekCount, filter: recentDates(stats.today, 7) },
    { label: "高意向", value: stats.highCount, filter: { intents: [4, 5] }, title: "比较有意向和明确接受" },
  ];
  return (
    <div className={styles.banner}>
      <h1 id="overview-title"><ChartNoAxesCombined size={21} />拜访概览</h1>
      <div className={styles.metrics}>
        {options.map(({ label, value, filter, title }) => (
          <button key={label} type="button" title={title || "查看" + label + "记录"}
            onClick={() => onFilter({ ...EMPTY_FILTERS, ...filter })}>
            <span>{label}<ChevronRight size={13} /></span>
            <strong>{value.toLocaleString("zh-CN")}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

interface WorkspaceProps {
  filters: VisitFilters;
  total: number;
  stats: Stats;
  overviewActions: ReactNode;
  children: ReactNode;
}

export default function VisitWorkspace({ filters, total, stats, overviewActions, children }: WorkspaceProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useOptimistic(filters);
  const [draft, setDraft] = useState<string | null>(null);
  const showMap = current.view === "map";
  const composing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const query = draft ?? current.q;
  const active = !!(query || current.intents.length || current.from || current.to);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(patch: Partial<VisitFilters>) {
    clearTimeout(timer.current);
    setDraft(null);
    const next = { ...current, page: 1, q: query.trim(), ...patch };
    startTransition(() => {
      setCurrent(next);
      router.replace(withFilters("/visits", next), { scroll: false });
    });
  }

  function switchView(map: boolean) {
    if (map === showMap) return;
    change({ view: map ? "map" : undefined, page: query.trim() === current.q ? current.page : 1 });
  }

  function search(value: string) {
    clearTimeout(timer.current);
    setDraft(value);
    if (!composing.current) timer.current = setTimeout(() => change({ q: value.trim() }), 300);
  }

  function toggle(level: number) {
    const { intents } = current;
    change({ intents: intents.includes(level) ? intents.filter((n) => n !== level) : [...intents, level].sort() });
  }

  return (
    <>
      <section className={styles.overview} aria-labelledby="overview-title">
        <Overview stats={stats} onFilter={change} />
        {overviewActions}
      </section>
      <div className={styles.workspace} data-map={showMap}>
        <section className={"panel " + styles.records} aria-labelledby="record-title">
          <div className={styles.toolbar}>
            <h2 id="record-title">拜访记录 <span aria-live="polite">{total}</span></h2>
            {active && (
              <button className={"link-btn " + styles.clear} aria-label="清空筛选" type="button" onClick={() => change(EMPTY_FILTERS)}>
                <CircleX size={18} /><span>清空筛选</span>
              </button>
            )}
            <button className={styles.sort} type="button" aria-label={current.sort === "desc" ? "最新优先" : "最早优先"}
              title={current.sort === "desc" ? "切换至最早优先" : "切换至最新优先"}
              onClick={() => change({ sort: current.sort === "desc" ? "asc" : "desc" })}>
              {current.sort === "desc" ? <ArrowDownWideNarrow size={17} /> : <ArrowUpWideNarrow size={17} />}
              <span>{current.sort === "desc" ? "最新优先" : "最早优先"}</span>
            </button>
            <div className={styles.switcher} role="group" aria-label="切换视图">
              <button type="button" aria-pressed={!showMap} onClick={() => switchView(false)}><List size={15} />列表</button>
              <button type="button" aria-pressed={showMap} onClick={() => switchView(true)}><MapIcon size={15} />地图</button>
            </div>
          </div>
          <div className={styles.searchRow}>
            <div className={styles.search}>
              <Search size={18} />
              <input type="search" aria-label="搜索拜访记录" value={query} maxLength={300}
                placeholder="搜索店名、地址、联系人或电话"
                onChange={(e) => search(e.target.value)}
                onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }}
                onCompositionEnd={(e) => { composing.current = false; search(e.currentTarget.value); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) change({ q: query.trim() });
                }} />
              {query && <button type="button" aria-label="清空搜索" onClick={() => change({ q: "" })}><X size={16} /></button>}
            </div>
            <DateFilter value={current} today={stats.today} onApply={change} />
          </div>
          <div className={styles.intents} role="group" aria-label="意愿筛选，可多选">
            <button type="button" aria-pressed={!current.intents.length} onClick={() => change({ intents: [] })}>全部</button>
            {INTENT_LEVELS.map((intent) => (
              <button key={intent.level} type="button" data-tone={intent.tone}
                aria-pressed={current.intents.includes(intent.level)} onClick={() => toggle(intent.level)}>
                <span className="dot" />{intent.label}
              </button>
            ))}
          </div>
          {(current.from || current.to) && (
            <button type="button" className={styles.mobileDate} onClick={() => change({ from: "", to: "" })}>
              {current.from === current.to ? current.from : (current.from || "最早") + " 至 " + (current.to || "至今")}
              <X size={14} />
            </button>
          )}
          <div className={styles.results} aria-busy={pending}>{children}</div>
        </section>
        <VisitMap filters={filters} total={total} showMap={showMap} pending={pending} />
      </div>
    </>
  );
}
