"use client";

import Link from "next/link";
import { CloudOff, RefreshCw } from "lucide-react";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main id="main" className="panel state mt-6" role="alert">
      <CloudOff />
      <h1>暂时无法加载记录</h1>
      <p className="meta">请检查网络或数据库连接后重试。</p>
      <div className="actions">
        <Link className="btn" href="/visits">返回列表</Link>
        <button type="button" onClick={retry} className="btn primary"><RefreshCw size={16} />重新加载</button>
      </div>
    </main>
  );
}
