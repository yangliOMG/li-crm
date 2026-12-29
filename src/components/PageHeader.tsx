import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export default function PageHeader({
  title, back, backLabel = "返回列表", actions, onBack,
}: {
  title: string; back: string; backLabel?: string; actions?: ReactNode; onBack?: () => void;
}) {
  return (
    <>
      <div className="app-actions">
        {onBack ? (
          <button type="button" className="back-link" onClick={onBack}><ArrowLeft size={17} />{backLabel}</button>
        ) : <Link href={back} className="back-link"><ArrowLeft size={17} />{backLabel}</Link>}
      </div>
      <header className="page-heading">
        <h1>{title}</h1>
        {actions && <div className="actions">{actions}</div>}
      </header>
    </>
  );
}
