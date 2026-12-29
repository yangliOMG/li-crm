"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { orderNumber } from "@/lib/order";
import { photoUrl } from "@/types/visit";
import Modal from "./Modal";
import styles from "./Visit.module.css";

export function DeleteVisit({ id, shopName, back, updatedAt, orderId }: {
  id: string; shopName: string; back: string; updatedAt: string; orderId?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "deleting" | "conflict" | "error">("idle");
  const deleting = status === "deleting";

  async function remove() {
    if (deleting) return;
    setStatus("deleting");
    try {
      const params = new URLSearchParams({ expectedUpdatedAt: updatedAt });
      if (orderId) params.set("confirmOrderId", String(orderId));
      const response = await fetch("/api/visits/" + id + "?" + params, { method: "DELETE" });
      if (response.status === 409) return setStatus("conflict");
      if (!response.ok && response.status !== 404) throw new Error();
      router.replace(back);
      router.refresh();
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <button type="button" className="btn danger" onClick={() => { setStatus("idle"); setOpen(true); }}>
        <Trash2 size={16} />删除
      </button>
      {open && (
        <Modal title="删除这条拜访记录？" busy={deleting} onClose={() => setOpen(false)}>
          <p className="wrap-anywhere">「{shopName}」的本次拜访记录和门头照片将一起删除，删除后无法恢复。</p>
          {orderId && <p className="notice error mt-3">关联订单 {orderNumber(orderId)}、全部产品排期和售后备注也将永久删除。</p>}
          {status === "error" && <p role="alert" className="notice error mt-3">删除失败，请检查网络后重试。</p>}
          {status === "conflict" && <p role="alert" className="notice mt-3">记录已被更新，请先查看最新内容再决定是否删除。</p>}
          <div className="dialog-actions">
            <button type="button" className="btn" disabled={deleting} onClick={() => setOpen(false)}>取消</button>
            {status === "conflict" ? (
              <button type="button" className="btn primary" onClick={() => { setOpen(false); router.refresh(); }}>
                查看最新记录
              </button>
            ) : (
              <button type="button" className="btn danger-solid" disabled={deleting} onClick={remove}>
                {deleting ? "删除中…" : orderId ? "同时删除拜访与订单" : "确认删除"}
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

export function PhotoGallery({ files, shopName }: { files: string[]; shopName: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const count = files.length;
  useEffect(() => {
    if (index === null || count < 2) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") setIndex((i) => i == null ? i : (i - 1 + count) % count);
      if (event.key === "ArrowRight") setIndex((i) => i == null ? i : (i + 1) % count);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count]);

  return (
    <>
      <ul className={styles.photos}>
        {files.map((filename, i) => (
          <li key={filename}>
            <button type="button" aria-label={"查看门头照片 " + (i + 1)} onClick={() => setIndex(i)}>
              <img src={photoUrl(filename, "thumb")} alt={shopName + "门头照片 " + (i + 1)} loading="lazy" />
              {i === 0 && <span className={styles.primaryTag}>主图</span>}
            </button>
          </li>
        ))}
      </ul>
      {index !== null && (
        <Modal className={styles.viewer} title={"门头照片 " + (index + 1) + " / " + count}
          onClose={() => setIndex(null)}>
          <img src={photoUrl(files[index])} alt={shopName + "门头照片 " + (index + 1)} />
          {count > 1 && (
            <div className="actions justify-center mt-4">
              <button type="button" className="btn" onClick={() => setIndex((index + count - 1) % count)}>
                <ChevronLeft size={17} />上一张
              </button>
              <button type="button" className="btn" onClick={() => setIndex((index + 1) % count)}>
                下一张<ChevronRight size={17} />
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
