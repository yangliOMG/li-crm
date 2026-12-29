"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight, Minus, Plus, ReceiptText } from "lucide-react";
import { formatMoney, MAX_PRODUCTS, MONEY, orderNumber, remainingAmount, shiftDate } from "@/lib/order";
import type { OrderDTO } from "@/lib/order-store";
import type { VisitSeed } from "@/lib/assistant/draft";
import styles from "./OrderFields.module.css";
import visitStyles from "./Visit.module.css";

const blank = { name: "", productionDate: "" };

export function newOrderDraft(order?: OrderDTO | null, seed?: VisitSeed["order"]) {
  const values = order ?? seed;
  const count = values?.quantity ?? (seed?.dates.length || 1);
  return {
    totalAmount: values?.totalAmount ?? "",
    prepaidAmount: values?.prepaidAmount ?? "",
    quantity: String(count),
    products: order?.products.map(({ name, productionDate }) => ({ name: name ?? "", productionDate }))
      ?? Array.from({ length: count }, (_, i) => ({ ...blank, productionDate: seed?.dates[i] ?? "" })),
    salesNotes: values?.salesNotes ?? "",
    productionNotes: values?.productionNotes ?? "",
    afterSalesNotes: values?.afterSalesNotes ?? "",
  };
}

type Draft = ReturnType<typeof newOrderDraft>;

export function orderInput(draft: Draft, existing: boolean) {
  const quantity = Number(draft.quantity);
  if (Number(remainingAmount(draft.totalAmount, draft.prepaidAmount)) < 0) {
    throw new Error("预付金额不能超过总金额");
  }
  return {
    ...draft, quantity, products: draft.products.slice(0, quantity),
    afterSalesNotes: existing ? undefined : draft.afterSalesNotes,
  };
}

const notes = [
  ["salesNotes", "销售备注", "客户需求、报价或付款约定"],
  ["productionNotes", "生产备注", "开发要求、交付标准等，会在开发日期表显示"],
  ["afterSalesNotes", "售后备注", "保修范围或回访约定，交付后可在售后服务中修改"],
] as const;

export default function OrderFields({ order, draft, onChange }: {
  order?: OrderDTO | null; draft: Draft; onChange: (value: Draft) => void;
}) {
  const { totalAmount, prepaidAmount, products, quantity } = draft;
  const count = Number(quantity);
  const visible = Number.isInteger(count) && count > 0 && count <= MAX_PRODUCTS ? count : 0;
  const rows = products.slice(0, visible);
  const firstDate = products[0].productionDate;
  const planned = rows.filter((row) => row.productionDate).length;
  const balance = MONEY.test(totalAmount) && MONEY.test(prepaidAmount)
    ? remainingAmount(totalAmount, prepaidAmount) : null;
  const invalid = balance !== null && Number(balance) < 0;

  function setQuantity(value: string) {
    const size = Number(value);
    // 收起多余的行时保留草稿，只有最终提交的行才会写入排期。
    const next = Number.isInteger(size) && size > products.length && size <= MAX_PRODUCTS
      ? products.concat(Array(size - products.length).fill(blank)) : products;
    onChange({ ...draft, quantity: value, products: next });
  }

  function updateRow(index: number, fields: Partial<typeof blank>) {
    const next = products.slice();
    next[index] = { ...next[index], ...fields };
    onChange({ ...draft, products: next });
  }

  function fillDates(daily: boolean) {
    onChange({ ...draft, products: products.map((row, index) =>
      index >= visible || row.productionDate ? row :
        { ...row, productionDate: daily ? shiftDate(firstDate, index) : firstDate }) });
  }

  return (
    <section className={`panel ${visitStyles.card} ${visitStyles.order}`}>
      <h2 className="section-title">
        <ReceiptText size={19} />订单信息
        {order && <Link className="link-btn ml-auto" href={"/orders/" + order.id}>{orderNumber(order.id)}</Link>}
      </h2>
      {order?.deliveredAt ? (
        <>
          <p>已交付 · 共 {order.quantity} 件 · {formatMoney(order.totalAmount)}</p>
          <p className="meta mt-2">金额和排期已锁定，可继续修改拜访信息。</p>
          <Link className="btn small mt-4" href={"/orders/" + order.id}>查看订单与售后备注<ChevronRight size={15} /></Link>
        </>
      ) : (
        <div className={styles.body}>
          <div className={styles.amounts}>
            {([["totalAmount", "总金额"], ["prepaidAmount", "预付金额"]] as const).map(([key, label]) => (
              <label key={key}>
                <span className="field-label">{label} <span className="required">*</span></span>
                <span className={styles.money}>
                  <span aria-hidden="true">¥</span>
                  <input aria-label={label} inputMode="decimal" className="field" required
                    pattern={MONEY.source} maxLength={13} title="请填写金额，最多 10 位整数及 2 位小数"
                    placeholder="0.00" value={draft[key]} aria-invalid={key === "prepaidAmount" && invalid}
                    onChange={(e) => onChange({ ...draft, [key]: e.target.value })} />
                </span>
              </label>
            ))}
          </div>
          <div className={styles.balance} aria-live="polite" data-invalid={invalid}>
            <span>尾款</span>
            <strong>{invalid ? "预付金额不能超过总金额" : balance ? formatMoney(balance) : "—"}</strong>
          </div>
          <div className={styles.counter}>
            <label className="field-label" htmlFor="order-quantity">销售产品数量 <span className="required">*</span></label>
            <div>
              <button type="button" aria-label="减少产品数量" disabled={!visible || count <= 1}
                onClick={() => setQuantity(String(count - 1))}><Minus size={16} /></button>
              <input type="number" id="order-quantity" aria-label="销售产品数量" inputMode="numeric"
                min={1} max={MAX_PRODUCTS} step={1} required value={quantity}
                onChange={(e) => setQuantity(e.target.value)} />
              <button type="button" aria-label="增加产品数量" disabled={count >= MAX_PRODUCTS}
                onClick={() => setQuantity(String(visible + 1))}><Plus size={16} /></button>
            </div>
          </div>
          {visible > 0 && (
            <div className={styles.plan}>
              <div className={styles.heading}>
                <CalendarDays size={16} />产品排期
                <span className="meta ml-auto">已排 {planned} / {visible} 件</span>
              </div>
              {visible > 1 && (
                <div className={styles.tools}>
                  <span>按第 1 件填空</span>
                  <button type="button" className="link-btn" disabled={!firstDate || planned === visible}
                    onClick={() => fillDates(false)}>同一天</button>
                  <button type="button" className="link-btn"
                    disabled={!firstDate || planned === visible || firstDate > shiftDate("9999-12-31", 1 - visible)}
                    onClick={() => fillDates(true)}>逐日顺排</button>
                </div>
              )}
              <div className={styles.rows}>
                {rows.map(({ name, productionDate }, index) => (
                  <div key={index} className={styles.row}>
                    <span className={styles.index}>{index + 1}</span>
                    <label>
                      <span className="field-label">开发内容</span>
                      <input aria-label={`产品 ${index + 1} 开发内容`} className="field" value={name} maxLength={120}
                        placeholder={`产品 ${index + 1}（可选）`} onChange={(e) => updateRow(index, { name: e.target.value })} />
                    </label>
                    <label>
                      <span className="field-label">生产日期 <span className="required">*</span></span>
                      <input type="date" aria-label={`产品 ${index + 1} 生产日期`} className="field"
                        value={productionDate} min="0001-01-01" max="9999-12-31" required
                        onChange={(e) => updateRow(index, { productionDate: e.target.value })} />
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}
          {notes.map(([key, label, placeholder]) => key === "afterSalesNotes" && order ? (
            <div key={key}>
              <span className="field-label">{label}</span>
              <span className="meta whitespace-pre-wrap">{order.afterSalesNotes || "暂无备注"}（交付后可编辑）</span>
            </div>
          ) : (
            <label key={key}>
              <span className="field-label">{label}</span>
              <textarea className="field" aria-label={label} maxLength={2000} rows={2} placeholder={placeholder}
                value={draft[key]} onChange={(e) => onChange({ ...draft, [key]: e.target.value })} />
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
