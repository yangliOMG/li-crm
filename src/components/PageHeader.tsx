import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export default function PageHeader({
  title, back, backLabel = "返回列表", actions,
}: {
  title: string; back: string; backLabel?: string; actions?: ReactNode;
}) {
  return (
    <>
      <div className="app-actions">
        <Link href={back} className="back-link"><ArrowLeft size={17} />{backLabel}</Link>
      </div>
      <header className="page-heading">
        <h1>{title}</h1>
        {actions && <div className="actions">{actions}</div>}
      </header>
    </>
  );
}
