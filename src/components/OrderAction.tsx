"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SquarePen, PackageCheck } from "lucide-react";
import { orderNumber } from "@/lib/order";
import Modal from "./Modal";

type Props = {
  id: number;
  shopName: string;
  version: string;
  compact?: boolean;
} & ({ action: "deliver" } | { action: "afterSales"; notes: string | null });

export default function OrderAction(props: Props) {
  const { id, shopName, version, action, compact } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const busy = saving || pending;
  const deliver = action === "deliver";

  function closeAndRefresh() {
    setOpen(false);
    startTransition(() => router.refresh());
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    const afterSalesNotes = deliver ? undefined : new FormData(event.currentTarget).get("notes");
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/orders/" + id, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expectedUpdatedAt: version, afterSalesNotes }),
      });
      if (!response.ok) {
        setConflict(response.status === 409 || response.status === 404);
        const data = await response.json().catch(() => null);
        setError(data?.error || "操作失败，请稍后重试。");
        return;
      }
      closeAndRefresh();
    } catch {
      setError("保存失败，请检查网络后重试。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button className={compact ? "btn small" : "btn primary"} type="button" disabled={busy}
        onClick={() => { setError(""); setConflict(false); setOpen(true); }}>
        {deliver ? <><PackageCheck size={17} />标记已交付</> : <><SquarePen size={16} />编辑售后备注</>}
      </button>
      {open && (
        <Modal title={deliver ? "确认整单交付？" : "编辑售后备注"} busy={busy} onClose={() => setOpen(false)}>
          <form onSubmit={submit}>
            <p className="wrap-anywhere mb-4">{shopName} · {orderNumber(id)}</p>
            {deliver ? (
              <p className="notice">请核对所有产品是否已交付。确认后将锁定订单金额与排期，并将该订单加入售后服务。</p>
            ) : (
              <label>
                <span className="field-label">售后备注</span>
                <textarea className="field resize-y" name="notes" defaultValue={props.notes ?? ""}
                  placeholder="记录回访时间、客户反馈和处理结果" rows={6} maxLength={2000} disabled={busy} />
              </label>
            )}
            {error && <div role="alert" className="notice error mt-3">{error}
              {conflict && <a href={"/orders/" + id} className="link-btn ml-2" target="_blank" rel="noopener">查看最新订单</a>}
            </div>}
            <div className="dialog-actions">
              <button className="btn" type="button" disabled={busy} onClick={() => setOpen(false)}>取消</button>
              {conflict ? (
                <button className="btn primary" type="button" onClick={closeAndRefresh}>关闭并刷新</button>
              ) : (
                <button className="btn primary" type="submit" disabled={busy}>
                  {busy ? "提交中…" : deliver ? "确认交付" : "保存备注"}
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
