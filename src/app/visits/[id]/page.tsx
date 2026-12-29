import Link from "next/link";
import { notFound } from "next/navigation";
import { Camera, Clock3, ContactRound, MapPin, MapPinned, Pencil, Phone, Store } from "lucide-react";
import { formatLatLng, groupByLocation } from "@/lib/geo";
import { getIntent } from "@/lib/intent";
import { ACCEPTED, formatMoney, orderNumber } from "@/lib/order";
import { parseFilters, withFilters } from "@/lib/visit-filters";
import { findVisit } from "@/lib/visit-query";
import { formatDateTime } from "@/lib/visit-time";
import MapOverview from "@/components/MapOverview";
import IntentBadge from "@/components/IntentBadge";
import PageHeader from "@/components/PageHeader";
import { DeleteVisit, PhotoGallery } from "@/components/VisitActions";
import styles from "@/components/Visit.module.css";

export const metadata = { title: "拜访详情" };

export default async function VisitDetailPage({ params, searchParams }: PageProps<"/visits/[id]">) {
  const { id } = await params;
  const visit = await findVisit(id);
  if (!visit) notFound();

  const filters = parseFilters(await searchParams);
  const back = withFilters("/visits", filters);
  const edit = withFilters("/visits/" + id + "/edit", filters);
  const { shopName, latitude, longitude, intentLevel, contactPhone, photos } = visit;
  const iso = visit.visitedAt.toISOString();
  const phone = contactPhone?.replace(/[^\d+()-]/g, "");
  return (
    <main id="main" className={styles.main}>
      <PageHeader title="拜访详情" back={back} backLabel={filters.view === "map" ? "返回地图" : "返回列表"} actions={
        <>
          <DeleteVisit id={id} shopName={shopName} back={back} updatedAt={visit.updatedAt.toISOString()} orderId={visit.order?.id} />
          <Link href={edit} className="btn primary"><Pencil size={16} />编辑</Link>
        </>
      } />
      <div className={styles.detail}>
        <div className={styles.column}>
          <section className={"panel " + styles.card}>
            <div className={styles.shopHeading}>
              <span><Store size={26} strokeWidth={1.7} /></span>
              <div>
                <h2>{shopName}</h2>
                <div className={styles.subline}>
                  <time dateTime={iso}><Clock3 size={14} />{formatDateTime(iso)}</time>
                  {visit.category && <span>{visit.category}</span>}
                </div>
              </div>
            </div>
            <div className={styles.verdict}>
              <IntentBadge level={intentLevel} />
              {visit.order ? (
                <div>
                  <Link className="link-btn" href={"/orders/" + visit.order.id}>
                    查看订单 {orderNumber(visit.order.id)}
                  </Link>
                  <p className="mt-1">
                    {visit.order.deliveredAt ? "已交付" : "待交付"} · {visit.order.products.length} 件 · {formatMoney(visit.order.totalAmount.toFixed(2))}
                  </p>
                </div>
              ) : intentLevel === ACCEPTED ? (
                <p>尚未关联订单，<Link href={edit} className="link-btn">补录订单信息</Link></p>
              ) : <p>{getIntent(intentLevel).desc}</p>}
            </div>
          </section>

          <section className={"panel " + styles.card}>
            <h2 className="section-title"><ContactRound size={19} />联系与跟进</h2>
            <dl className={styles.contacts}>
              <div><dt>联系人</dt><dd>{visit.contactName || "—"}</dd></div>
              <div>
                <dt>联系电话</dt>
                <dd>{phone && /\d/.test(phone) ? (
                  <a href={"tel:" + phone}><Phone size={15} />{contactPhone}</a>
                ) : contactPhone || "—"}</dd>
              </div>
              <div><dt>业务员</dt><dd>{visit.salesperson || "—"}</dd></div>
              <div><dt>陌拜备注</dt><dd>{visit.notes || "—"}</dd></div>
            </dl>
          </section>
        </div>

        <div className={styles.column}>
          <section className={"panel " + styles.card}>
            <h2 className="section-title"><MapPinned size={19} />门店位置</h2>
            <p className={styles.detailAddress}><MapPin size={16} />{visit.address || "未填写地址"}</p>
            {latitude != null && longitude != null ? (
              <>
                <MapOverview groups={groupByLocation([{ id, shopName, lat: latitude, lng: longitude, intentLevel, visitedAt: iso }])} />
                <p className="meta mt-3">{formatLatLng(latitude, longitude)} · GCJ-02</p>
              </>
            ) : <p className="meta">尚未标记坐标，<Link href={edit} className="link-btn">编辑位置</Link></p>}
          </section>
          <section className={"panel " + styles.card}>
            <h2 className="section-title"><Camera size={19} />门头照片</h2>
            {photos.length ? (
              <PhotoGallery shopName={shopName} files={photos.map((photo) => photo.filename)} />
            ) : <p className="meta">尚未上传门头照片，<Link href={edit} className="link-btn">添加照片</Link></p>}
          </section>
        </div>
      </div>
    </main>
  );
}
