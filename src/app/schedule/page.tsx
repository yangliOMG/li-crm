import Form from "next/form";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Store } from "lucide-react";
import { dateKey, orderNumber, productLabel, productionDay, SCHEDULE_DAYS, shiftDate } from "@/lib/order";
import { scheduleProducts, scheduleStart } from "@/lib/order-query";
import { dayString } from "@/lib/visit-time";
import OrderStatus from "@/components/OrderStatus";
import styles from "./Schedule.module.css";

export const metadata = { title: "开发日期表" };

const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export default async function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  const start = scheduleStart(await searchParams);
  const today = dayString(new Date());
  const products = await scheduleProducts(start);
  const days = Array.from({ length: SCHEDULE_DAYS }, (_, i) => {
    const date = shiftDate(start, i);
    return {
      date, weekday: weekdays[productionDay(date).getUTCDay()],
      items: products.filter((p) => dateKey(p.productionDate) === date),
    };
  });
  const end = days[days.length - 1].date;
  const orderCount = new Set(products.map((p) => p.orderId)).size;
  const prev = start > "0001-01-07" ? shiftDate(start, -SCHEDULE_DAYS) : null;
  const next = end < "9999-12-25" ? shiftDate(start, SCHEDULE_DAYS) : null;

  return (
    <main id="main" className={styles.main}>
      <header className="page-heading">
        <h1>开发日期表</h1>
        <Form className={styles.jump} action="/schedule" key={start}>
          <input className="field" aria-label="起始日期" type="date" name="start" defaultValue={start}
            min="0001-01-01" max="9999-12-25" required />
          <button className="btn primary" type="submit">查看排期</button>
        </Form>
      </header>
      <section className={"panel " + styles.overview} aria-label="七天概览">
        <div className={styles.toolbar}>
          <div className={styles.range}>
            <h2><CalendarDays size={19} />{start} 至 {end}</h2>
            <p className="meta">共 {orderCount} 笔订单 · {products.length} 件产品</p>
          </div>
          <nav aria-label="切换日期">
            {prev ? <Link className="btn small" href={"/schedule?start=" + prev}><ChevronLeft size={16} />前 7 天</Link>
              : <button className="btn small" disabled>前 7 天</button>}
            <Link href="/schedule" className="btn small">回到今天</Link>
            {next ? <Link className="btn small" href={"/schedule?start=" + next}>后 7 天<ChevronRight size={16} /></Link>
              : <button className="btn small" disabled>后 7 天</button>}
          </nav>
        </div>
        <ol className={styles.week}>
          {days.map(({ date, weekday, items }) => {
            const content = (
              <>
                <span>{date === today ? "今天" : weekday}</span>
                <strong>{date.slice(5).replace("-", "/")}</strong>
                <span>{items.length ? items.length + " 件" : "—"}</span>
              </>
            );
            return (
              <li key={date} aria-current={date === today ? "date" : undefined}>
                {items.length ? <a href={"#day-" + date}>{content}</a> : <div>{content}</div>}
              </li>
            );
          })}
        </ol>
      </section>
      {!products.length && <section className={"panel state " + styles.empty}>
        <ClipboardList /><h2>这 7 天暂无开发排期</h2>
        <p className="meta">选择其他起始日期，或在订单中为产品安排生产日期。</p>
        <Link className="btn small" href="/orders">查看订单<ChevronRight size={15} /></Link>
      </section>}
      {days.filter((day) => day.items.length).map(({ date, weekday, items }) => (
        <section className={"panel " + styles.day} key={date} id={"day-" + date}>
          <h2>
            <time dateTime={date}>{date.slice(5, 7)} 月 {date.slice(8)} 日</time>
            <span>{weekday}</span>
            {date === today && <span className="badge" data-tone="emerald">今天</span>}
            <span className="meta ml-auto">{items.length} 件</span>
          </h2>
          <ul>
            {items.map(({ orderId, order, position, name }) => (
              <li key={orderId + "-" + position}>
                <Link href={`/orders/${orderId}?source=schedule&start=${start}`} prefetch={false} className={styles.row}>
                  <div className={styles.product}>
                    <h3>{productLabel(position, name)}</h3>
                    <p className="meta">{orderNumber(orderId)} · 第 {position} / {order._count.products} 件</p>
                  </div>
                  <div className={styles.customer}>
                    <p><Store size={15} /><span>{order.visit.shopName}</span></p>
                    {order.visit.salesperson && <p className="meta"><span>业务员 {order.visit.salesperson}</span></p>}
                  </div>
                  {order.productionNotes && <p className={styles.note}>{order.productionNotes}</p>}
                  <div className={styles.status}>
                    <OrderStatus delivered={!!order.deliveredAt} /><ChevronRight size={16} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
