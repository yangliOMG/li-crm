"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, LogIn } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // next 由 proxy 写入，已在服务端用 safeNextPath 校验过，这里再兜一层
  const rawNext = searchParams.get("next");
  const next = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        // 整页跳转，确保 proxy 重新校验并带上新 Cookie
        window.location.assign(next);
        return;
      }
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "登录失败，请重试");
      setPassword("");
    } catch {
      setError("网络异常，请重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main id="main" className="panel state mt-6">
      <KeyRound />
      <h1>需要访问口令</h1>
      <p className="meta">这套系统记录了商户信息和门头照片，请输入口令后继续。</p>

      <form onSubmit={submit} className="login-form">
        <label className="field-label" htmlFor="access-password">访问口令</label>
        <input
          id="access-password"
          className="field"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          autoFocus
          required
        />
        {error && <p className="notice error" role="alert">{error}</p>}
        <button type="submit" className="btn primary" disabled={submitting || !password}>
          <LogIn size={16} />
          {submitting ? "正在验证…" : "进入"}
        </button>
      </form>
    </main>
  );
}

export default function LoginPage() {
  // useSearchParams 需要 Suspense 边界，否则静态渲染会报错
  return (
    <Suspense fallback={<main id="main" className="panel state mt-6"><p className="meta">加载中…</p></main>}>
      <LoginForm />
    </Suspense>
  );
}
