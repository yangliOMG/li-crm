import Form from "next/form";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Headset, Plus, ReceiptText, Search, SearchX } from "lucide-react";
import { formatMoney, orderNumber, productLabel } from "@/lib/order";
import { listOrders, orderFilters, orderLink } from "@/lib/order-query";
import { formatDateTime } from "@/lib/visit-time";
import type { PageParams } from "@/lib/visit-filters";
import OrderAction from "./OrderAction";
import OrderStatus from "./OrderStatus";
import styles from "./OrderList.module.css";

export default async function OrderList({ query, service = false }: { query: PageParams; service?: boolean }) {
  const filters = orderFilters(query, service);
  const { items, total, page, pageSize, totalAmount, prepaidAmount } = await listOrders(filters, service);
  const path = service ? "/after-sales" : "/orders";
  const title = service ? "售后服务" : "订单信息查询";
  const filtered = !!filters.q || (!service && filters.status !== "all");
  const pages = Math.ceil(total / pageSize);

  return (
    <main id="main" className={styles.main}>
      <header className="page-heading">
        <div>
          <h1>{title}</h1>
          {service && <p className="meta mt-1">已交付的订单按交付时间从近到远排列</p>}
        </div>
        {!service && <Link href="/visits/new?order=1" className="btn primary"><Plus size={18} />新增订单</Link>}
      </header>
      <section aria-label={title + "列表"} className={"panel " + styles.panel}>
        <Form action={path} key={orderLink(path, filters)} className={styles.filters} role="search">
          <label className={styles.search}>
            <Search size={18} />
            <input aria-label="搜索订单" name="q" type="search" className="field" maxLength={120}
              placeholder="订单号、门店、电话等" title="支持订单号、门店、联系人、电话、业务员或开发内容" defaultValue={filters.q} />
          </label>
          {!service && <select className="field" name="status" aria-label="交付状态" defaultValue={filters.status}>
            <option value="all">全部状态</option>
            <option value="pending">待交付</option>
            <option value="delivered">已交付</option>
          </select>}
          <button className="btn primary" type="submit">查询</button>
          {filtered && <Link className="link-btn" href={path}>清空筛选</Link>}
        </Form>
        <div className={styles.summary}>
          <span>{filtered ? "匹配" : service ? "已交付" : "共"} <b>{total}</b> 笔订单</span>
          {!service && total > 0 && (
            <>
              <span>总金额 <b>{formatMoney(totalAmount)}</b></span>
              <span>预付金额 <b>{formatMoney(prepaidAmount)}</b></span>
            </>
          )}
        </div>

        {items.length === 0 ? (
          <div className="state">
            {filtered ? (
              <>
                <SearchX /><h2>没有匹配的订单</h2>
                <p className="meta">请检查订单号或换个关键词试试。</p>
                <Link className="btn small" href={path}>{service ? "查看全部已交付订单" : "查看全部订单"}</Link>
              </>
            ) : service ? (
              <>
                <Headset /><h2>还没有已交付的订单</h2>
                <p className="meta">在订单详情确认交付后，就可以在这里记录售后情况。</p>
                <Link className="btn small" href="/orders?status=pending">查看待交付订单<ChevronRight size={15} /></Link>
              </>
            ) : (
              <>
                <ReceiptText /><h2>还没有订单</h2>
                <p className="meta">新增或编辑拜访时，选择「明确接受」即可填写订单与产品排期。</p>
                <Link className="btn small" href="/visits">从已有拜访下单<ChevronRight size={15} /></Link>
              </>
            )}
          </div>
        ) : (
          <table className={styles.table} data-service={service}>
            <thead>
              <tr>
                <th scope="col">门店 / 订单号</th>
                <th scope="col">联系人 / 电话</th>
                {service ? (
                  <><th scope="col">交付时间</th><th scope="col">售后备注</th></>
                ) : (
                  <><th scope="col">产品 / 首个排期</th><th scope="col">总金额 / 预付</th><th scope="col">交付状态</th></>
                )}
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map(({ id, visit, firstProduct, quantity, deliveredAt, afterSalesNotes, ...order }) => {
                const href = orderLink("/orders/" + id, { ...filters, page }, service ? "service" : "orders");
                return (
                  <tr key={id}>
                    <td className={styles.customer}>
                      <Link href={href} prefetch={false}><strong>{visit.shopName}</strong>
                        <span>{orderNumber(id)}</span>
                      </Link>
                    </td>
                    <td className={styles.contact}>
                      <span>{visit.contactName || "未填联系人"}</span>
                      <span>{visit.contactPhone || "暂无电话"}</span>
                    </td>
                    {service ? (
                      <>
                        <td className={styles.date}>
                          <span className={styles.mobile}>交付于 </span>
                          {deliveredAt && <time dateTime={deliveredAt}>{formatDateTime(deliveredAt)}</time>}
                        </td>
                        <td className={styles.notes}>
                          <span className={styles.mobile}>售后备注</span>
                          <p>{afterSalesNotes || <span className="meta">暂无备注</span>}</p>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className={styles.products}>
                          <span>{firstProduct && productLabel(firstProduct.position, firstProduct.name)}</span>
                          <span>{quantity} 件 · {firstProduct?.productionDate}</span>
                        </td>
                        <td className={styles.amount}>
                          <strong>{formatMoney(order.totalAmount)}</strong>
                          <span>预付 {formatMoney(order.prepaidAmount)}</span>
                        </td>
                        <td className={styles.status}><OrderStatus delivered={!!deliveredAt} /></td>
                      </>
                    )}
                    <td className={styles.action}>
                      {service ? (
                        <OrderAction action="afterSales" id={id} shopName={visit.shopName}
                          version={visit.updatedAt.toISOString()} notes={afterSalesNotes} compact />
                      ) : (
                        <Link className="link-btn" href={href} prefetch={false}>查看详情<ChevronRight size={15} /></Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {pages > 1 && (
          <nav aria-label="订单分页" className={styles.pagination}>
            {page > 1 ? <Link className="btn small" href={orderLink(path, { ...filters, page: page - 1 })}>
              <ChevronLeft size={15} />上一页
            </Link> : <button className="btn small" disabled>上一页</button>}
            <span>{page} / {pages}</span>
            {page < pages ? <Link className="btn small" href={orderLink(path, { ...filters, page: page + 1 })}>
              下一页<ChevronRight size={15} />
            </Link> : <button className="btn small" disabled>下一页</button>}
          </nav>
        )}
      </section>
    </main>
  );
}
