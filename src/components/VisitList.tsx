import Link from "next/link";
import { Camera, ChevronLeft, ChevronRight, Clock3, MapPin, Store, UserRound } from "lucide-react";
import { withFilters, type VisitFilters } from "@/lib/visit-filters";
import { ACCEPTED } from "@/lib/order";
import type { listCards } from "@/lib/visit-query";
import { photoUrl, formatDateTime } from "@/types/visit";
import IntentBadge from "./IntentBadge";
import styles from "./Workspace.module.css";

type CardPage = Awaited<ReturnType<typeof listCards>>;

export default function VisitList({ data, filters }: { data: CardPage; filters: VisitFilters }) {
  const { items, page, total, pageSize } = data;
  const pages = Math.ceil(total / pageSize);
  return (
    <>
      <ul className={styles.rows}>
        {items.map((visit) => {
          const cover = visit.photos[0];
          const iso = visit.visitedAt.toISOString();
          const person = visit.contactName || visit.salesperson;
          return (
            <li key={visit.id}>
              <Link className={styles.row} href={withFilters("/visits/" + visit.id, filters)} prefetch={false}>
                <span className={styles.cover} aria-hidden="true">
                  {cover ? (
                    <img src={photoUrl(cover.filename, "thumb")} loading="lazy" decoding="async" alt="" />
                  ) : (
                    <Store size={29} strokeWidth={1.6} />
                  )}
                  {visit._count.photos > 1 &&
                    <span><Camera size={11} />{visit._count.photos}</span>}
                </span>
                <div className={styles.content}>
                  <div className={styles.title}>
                    <h3>{visit.shopName}</h3>
                    {visit.category && <span>{visit.category}</span>}
                  </div>
                  <p className={styles.address}><MapPin size={14} /><span>{visit.address || "未填写地址"}</span></p>
                  <div className={styles.metadata}>
                    <time dateTime={iso}><Clock3 size={13} />{formatDateTime(iso)}</time>
                    {visit.intentLevel === ACCEPTED ? (
                      <strong className={styles.orderState}>
                        {visit.order ? visit.order.deliveredAt ? "已交付" : "待交付" : "待补单"}
                      </strong>
                    ) : person && <span><UserRound size={13} />{person}</span>}
                  </div>
                </div>
                <IntentBadge level={visit.intentLevel} />
                <ChevronRight size={17} className={styles.arrow} />
              </Link>
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <nav className={styles.pagination} aria-label="列表分页">
          {page > 1 ? (
            <Link href={withFilters("/visits", { ...filters, page: page - 1 })} className="btn small">
              <ChevronLeft size={15} />上一页
            </Link>
          ) : <button type="button" disabled className="btn small"><ChevronLeft size={15} />上一页</button>}
          <span>{page} / {pages}</span>
          {page < pages ? (
            <Link href={withFilters("/visits", { ...filters, page: page + 1 })} className="btn small">
              下一页<ChevronRight size={15} />
            </Link>
          ) : <button type="button" disabled className="btn small">下一页<ChevronRight size={15} /></button>}
        </nav>
      )}
    </>
  );
}
