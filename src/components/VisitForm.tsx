"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Check, ContactRound, Gauge, LoaderCircle, MapPinned, Store } from "lucide-react";
import { ACCEPTED } from "@/lib/order";
import type { VisitSeed } from "@/lib/assistant/draft";
import { isValidLatLng } from "@/lib/geo";
import { photoUrl, toDatetimeLocal, type VisitDTO } from "@/types/visit";
import PageHeader from "./PageHeader";
import MapPicker from "./MapPicker";
import PhotoUploader, { type DraftPhoto } from "./PhotoUploader";
import OrderFields, { newOrderDraft, orderInput } from "./OrderFields";
import IntentPicker from "./IntentPicker";
import styles from "./Visit.module.css";

interface VisitFormProps {
  initial?: VisitDTO;
  seed?: VisitSeed;
  onBack?: () => void;
  newOrder?: boolean;
  time: string;
  back: string;
}

function readFields(form: HTMLFormElement, initial?: VisitDTO) {
  const data = new FormData(form);
  const text = (key: string) => String(data.get(key) ?? "").trim() || null;
  const shopName = text("shopName");
  if (!shopName) throw new Error("请填写店名");
  const latitude = text("latitude") === null ? null : Number(text("latitude"));
  const longitude = text("longitude") === null ? null : Number(text("longitude"));
  if ((latitude !== null || longitude !== null) && !isValidLatLng(latitude, longitude)) {
    throw new Error("请检查门店经纬度，或清除选点后保存。");
  }
  const time = text("visitedAt");
  // 编辑其他字段时保留原始拜访时间的秒和毫秒。
  const visitedAt = time && (!initial || time !== toDatetimeLocal(initial.visitedAt))
    ? new Date(time + "+08:00").toISOString() : undefined;

  return {
    shopName, latitude, longitude, visitedAt,
    category: text("category"), address: text("address"),
    contactName: text("contactName"), contactPhone: text("contactPhone"),
    salesperson: text("salesperson"), notes: text("notes"),
    intentLevel: Number(text("intentLevel")), expectedUpdatedAt: initial?.updatedAt,
  };
}

function visitRequest(fields: ReturnType<typeof readFields> & { order?: ReturnType<typeof orderInput> }, photos: DraftPhoto[], initial?: VisitDTO) {
  const changed = !initial || photos.length !== initial.photos.length ||
    photos.some((p, i) => "file" in p || p.filename !== initial.photos[i].filename);
  const body = new FormData();
  const manifest = changed ? photos.map((p, index) => {
    if ("file" in p) {
      body.append("files", p.file);
      return null;
    }
    return { filename: p.filename, mimeType: p.mimeType, size: p.size, isPrimary: index === 0 };
  }) : undefined;
  const json = JSON.stringify({ ...fields, photos: manifest });
  if (!body.has("files")) {
    return { body: json, headers: { "Content-Type": "application/json" } };
  }
  body.set("visit", json);
  return { body };
}

export default function VisitForm({ initial, time, back, newOrder, seed, onBack }: VisitFormProps) {
  const router = useRouter();
  const defaults = initial ?? seed;
  const [shopName, setShopName] = useState(defaults?.shopName ?? "");
  const [level, setLevel] = useState(defaults?.intentLevel ?? (newOrder ? ACCEPTED : seed ? 0 : 3));
  const [draft, setDraft] = useState(() => newOrderDraft(initial?.order, seed?.order));
  const [changedOrder, setChangedOrder] = useState(false);
  const accepted = level === ACCEPTED;
  const creatingOrder = accepted && !initial?.order;
  const editingOrder = accepted && !initial?.order?.deliveredAt;
  const title = initial
    ? back.startsWith("/orders/") ? "编辑订单" : "编辑陌拜记录"
    : newOrder && accepted ? "新增订单" : "新增陌拜记录";
  const [photos, setPhotos] = useState<DraftPhoto[]>(() =>
    (initial?.photos ?? []).map(({ filename, mimeType, size }) => ({
      filename, mimeType, size, url: photoUrl(filename, "thumb"),
    })));
  const [resolving, setResolving] = useState(false);
  const [progress, setProgress] = useState("");
  const busy = useRef(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || resolving) return;
    busy.current = true;
    setError("");
    setConflict(false);

    try {
      const fields = readFields(event.currentTarget, initial);
      const order = editingOrder && (creatingOrder || changedOrder)
        ? orderInput(draft, !!initial?.order) : undefined;
      const request = visitRequest({ ...fields, order }, photos, initial);
      setProgress(request.body instanceof FormData ? "正在上传照片…" : "保存中…");
      const res = await fetch(initial ? "/api/visits/" + initial.id : "/api/visits", {
        method: initial ? "PATCH" : "POST", ...request,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setConflict(res.status === 409);
        throw new Error(data?.error || "保存失败，请稍后重试。");
      }
      const target = creatingOrder ? "/orders/" + (await res.json()).item.order.id : initial ? back : "/visits";
      router.replace(target);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof TypeError)
        ? reason.message : "保存失败，请检查网络后重试。");
      busy.current = false;
      setProgress("");
    }
  }

  return (
    <form onSubmit={submit} autoComplete="off" className={styles.entry}>
      <PageHeader title={title} back={back} onBack={onBack}
        backLabel={onBack ? "返回对话" : initial ? "返回详情" : newOrder ? "返回订单列表" : "返回列表"} />
      <fieldset className={styles.form} data-order={editingOrder} disabled={!!progress}>
        <div className={styles.column}>
          <section className={"panel " + styles.card + " " + styles.shop}>
            <h2 className="section-title"><Store size={19} />店铺信息</h2>
            <div className={styles.fields}>
              <label>
                <span className="field-label">店名 <span className="required">*</span></span>
                <input name="shopName" className="field" value={shopName} required maxLength={120}
                  placeholder="输入店铺名称" onChange={(e) => setShopName(e.target.value)} />
              </label>
              <label>
                <span className="field-label">行业 / 业态</span>
                <input name="category" className="field" defaultValue={defaults?.category ?? ""}
                  placeholder="如餐饮、零售、美业" maxLength={60} />
              </label>
            </div>
          </section>
          <section className={"panel " + styles.card + " " + styles.intent}>
            <h2 className="section-title"><Gauge size={19} />拜访意愿 <span className="required">*</span></h2>
            <IntentPicker level={level} locked={!!initial?.order} onChange={(value) => { setLevel(value); setError(""); }} />
          </section>
          {accepted && <OrderFields order={initial?.order} draft={draft} onChange={(next) => {
            setDraft(next);
            setChangedOrder(true);
            if (!conflict) setError("");
          }} />}
        </div>
        <section className={"panel " + styles.card + " " + styles.followup}>
          <h2 className="section-title"><ContactRound size={19} />联系与跟进</h2>
          <div className={styles.fields}>
            <label>
              <span className="field-label">联系人</span>
              <input name="contactName" className="field" maxLength={60} placeholder="姓名或称呼"
                defaultValue={defaults?.contactName ?? ""} />
            </label>
            <label>
              <span className="field-label">联系电话</span>
              <input name="contactPhone" type="tel" inputMode="tel" className="field" maxLength={40}
                placeholder="手机或座机号码" defaultValue={defaults?.contactPhone ?? ""} />
            </label>
            <label>
              <span className="field-label">业务员</span>
              <input name="salesperson" className="field" maxLength={60} placeholder="本次拜访人"
                defaultValue={defaults?.salesperson ?? ""} />
            </label>
            <label>
              <span className="field-label">拜访时间</span>
              <input name="visitedAt" type="datetime-local" className="field" defaultValue={time} required
                min="0001-01-01T00:00" max="9999-12-31T23:59" />
            </label>
            <label className={styles.notes}>
              <span className="field-label">陌拜备注</span>
              <textarea name="notes" className="field" rows={4} maxLength={2000}
                placeholder="记录沟通重点、客户顾虑和下次跟进安排" defaultValue={defaults?.notes ?? ""} />
            </label>
          </div>
        </section>
        <div className={styles.column}>
          <section className={"panel " + styles.card + " " + styles.location}>
            <h2 className="section-title"><MapPinned size={19} />门店位置</h2>
            <MapPicker initial={initial} suggestedAddress={seed?.address} shopName={shopName}
              onShopName={setShopName} onResolving={setResolving} disabled={!!progress} />
          </section>
          <section className={"panel " + styles.card + " " + styles.images}>
            <h2 className="section-title"><Camera size={19} />门头照片</h2>
            <PhotoUploader value={photos} onChange={setPhotos} />
          </section>
        </div>
      </fieldset>

      <div className={styles.saveBar}>
        {error && (
          <div role="alert" className="notice error">
            {error}
            {conflict && <a className="link-btn ml-2" href={back} target="_blank" rel="noopener">查看最新记录</a>}
          </div>
        )}
        {!error && <span className="meta">带 <span className="required">*</span> 的为必填项</span>}
        <div className="actions">
          {!!progress || onBack ? <button className="btn" type="button" disabled={!!progress} onClick={onBack}>取消</button> :
            <Link className="btn" href={back}>取消</Link>}
          <button className="btn primary" type="submit" disabled={!!progress || resolving}>
            {progress || resolving ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={18} />}
            {progress || (resolving ? "正在获取地址…" : creatingOrder ? "保存并创建订单" : initial ? "保存修改" : "保存陌拜记录")}
          </button>
        </div>
      </div>
    </form>
  );
}
