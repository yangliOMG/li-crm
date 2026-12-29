import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main id="main" className="panel state mt-6">
      <FileQuestion />
      <h1>找不到这条记录</h1>
      <p className="meta">记录可能已删除，或链接有误。</p>
      <Link href="/visits" className="btn primary">返回列表</Link>
    </main>
  );
}
