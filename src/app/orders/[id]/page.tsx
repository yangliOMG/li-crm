import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, ClipboardList, Pencil, Phone, Store } from "lucide-react";
import { formatMoney, orderNumber, parseOrderId, productLabel, remainingAmount } from "@/lib/order";
import { findOrder, orderFilters, orderLink, orderPageLink, scheduleStart } from "@/lib/order-query";
import { formatDateTime } from "@/lib/visit-time";
import PageHeader from "@/components/PageHeader";
import OrderAction from "@/components/OrderAction";
import OrderStatus from "@/components/OrderStatus";
import styles from "@/components/OrderDetail.module.css";

export const metadata = { title: "订单详情" };

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  const id = parseOrderId((await params).id);
  if (!id) notFound();
  const order = await findOrder(id);
  if (!order) notFound();

  const query = await searchParams;
  const service = query.source === "service";
  const schedule = query.source === "schedule";
  const back = schedule ? "/schedule?start=" + scheduleStart(query)
    : orderLink(service ? "/after-sales" : "/orders", orderFilters(query, service));
  const { visit, totalAmount, prepaidAmount, deliveredAt, products } = order;
  const action = { id, shopName: visit.shopName, version: visit.updatedAt.toISOString() };
  const phone = visit.contactPhone?.replace(/[^\d+()-]/g, "");
  const edit = orderPageLink("/visits/" + visit.id + "/edit", query, true);
  const amounts = [
    ["总金额", totalAmount], ["预付金额", prepaidAmount], ["尾款", remainingAmount(totalAmount, prepaidAmount)],
  ];
  const notes = [["销售备注", order.salesNotes], ["生产备注", order.productionNotes], ["售后备注", order.afterSalesNotes]];

  return (
    <main id="main" className={styles.main}>
      <PageHeader title="订单详情" back={back}
        backLabel={schedule ? "返回开发日期表" : service ? "返回售后服务" : "返回订单列表"}
        actions={deliveredAt ? <OrderAction {...action} action="afterSales" notes={order.afterSalesNotes} /> : (
          <>
            <Link className="btn" href={edit}><Pencil size={16} />编辑订单</Link>
            <OrderAction {...action} action="deliver" />
          </>
        )} />
      <section className={"panel " + styles.summary}>
        <div>
          <div className={styles.reference}>
            <span>{orderNumber(id)}</span><OrderStatus delivered={!!deliveredAt} />
          </div>
          <h2>{visit.shopName}</h2>
          <p className="meta">下单于 {formatDateTime(order.createdAt)}
            {deliveredAt && <span>交付于 {formatDateTime(deliveredAt)}</span>}
          </p>
        </div>
        <dl className={styles.amounts}>
          {amounts.map(([label, amount]) => (
            <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>
          ))}
        </dl>
      </section>
      <div className={styles.columns}>
        <section className={"panel " + styles.card}>
          <h2 className="section-title"><CalendarDays size={19} />产品排期
            <span className="meta ml-auto">共 {order.quantity} 件</span>
          </h2>
          <div className={styles.labels}><span>开发内容</span><span>生产日期</span></div>
          <ol className={styles.products}>
            {products.map(({ position, name, productionDate }) => (
              <li key={position}>
                <span>{position}</span>
                <strong>{productLabel(position, name)}</strong>
                <Link href={"/schedule?start=" + (productionDate > "9999-12-25" ? "9999-12-25" : productionDate)}
                  title="在开发日期表查看" className="link-btn">
                  <time dateTime={productionDate}>{productionDate}</time><ChevronRight size={15} />
                </Link>
              </li>
            ))}
          </ol>
        </section>
        <section className={"panel " + styles.card}>
          <h2 className="section-title"><Store size={19} />客户信息
            <Link className="link-btn ml-auto" href={"/visits/" + visit.id}>查看拜访记录</Link>
          </h2>
          <dl className={styles.contact}>
            <div><dt>联系人</dt><dd>{visit.contactName || "—"}</dd></div>
            <div><dt>联系电话</dt><dd>
              {phone && /\d/.test(phone) ? (
                <a className="link-btn" href={"tel:" + phone}><Phone size={14} />{visit.contactPhone}</a>
              ) : visit.contactPhone || "—"}
            </dd></div>
            <div><dt>门店地址</dt><dd>{visit.address || "—"}</dd></div>
            <div><dt>业务员</dt><dd>{visit.salesperson || "—"}</dd></div>
          </dl>
        </section>
        <section className={"panel " + styles.card + " " + styles.notes}>
          <h2 className="section-title"><ClipboardList size={19} />订单备注</h2>
          <dl>
            {notes.map(([label, text]) => (
              <div key={label}><dt>{label}</dt><dd>{text || <span className="meta">暂无备注</span>}</dd></div>
            ))}
          </dl>
        </section>
      </div>
    </main>
  );
}
