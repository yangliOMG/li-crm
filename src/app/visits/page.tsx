import Link from "next/link";
import { CalendarDays, Plus, SearchX, Store } from "lucide-react";
import { parseFilters, withFilters, type PageParams } from "@/lib/visit-filters";
import { listCards, visitStats, visitWhere } from "@/lib/visit-query";
import { startOfDay } from "@/lib/visit-time";
import VisitWorkspace from "@/components/VisitWorkspace";
import VisitList from "@/components/VisitList";
import styles from "@/components/Workspace.module.css";

export const metadata = { title: "拜访总览" };

export default async function VisitsPage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const filters = parseFilters(await searchParams);
  const where = visitWhere(filters);
  if (!where) {
    return (
      <main id="main" className="panel state mt-6">
        <h1>拜访日期范围无效</h1>
        <Link href="/visits" className="btn primary">清空筛选</Link>
      </main>
    );
  }
  const [result, stats] = await Promise.all([listCards(where, filters), visitStats()]);
  const current = { ...filters, page: result.page };
  const date = startOfDay(stats.today).toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "long", day: "numeric", weekday: "long",
  });
  const filtered = !!(filters.q || filters.intents.length || filters.from || filters.to);
  return (
    <main id="main" className={styles.main}>
      <VisitWorkspace filters={current} total={result.total} stats={stats} overviewActions={
        <div className={"app-actions " + styles.overviewActions}>
          <time dateTime={stats.today} className={styles.date}><CalendarDays size={17} />{date}</time>
          <Link className="btn primary" href={withFilters("/visits/new", current)}>
            <Plus size={19} strokeWidth={2.3} />新增陌拜
          </Link>
        </div>
      }>
        {result.total ? (
          <VisitList data={result} filters={current} />
        ) : filtered ? (
          <div className="state">
            <SearchX />
            <h3>没有匹配的拜访记录</h3>
            <p className="meta">试试其他关键词，或放宽筛选条件。</p>
            <Link className="btn small" href="/visits">查看全部记录</Link>
          </div>
        ) : (
          <div className="state">
            <Store />
            <h3>还没有拜访记录</h3>
            <p className="meta">从第一家门店开始，记下位置、照片和沟通意愿。</p>
            <Link className="btn small primary" href="/visits/new"><Plus size={16} />记录首次拜访</Link>
          </div>
        )}
      </VisitWorkspace>
    </main>
  );
}
