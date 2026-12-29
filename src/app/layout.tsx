import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import MainNav from "@/components/MainNav";
import { APP_NAME, APP_SUBTITLE } from "@/lib/app-config";

export const metadata: Metadata = {
  title: { default: "AI 助手 · " + APP_NAME, template: "%s · " + APP_NAME },
  description: APP_SUBTITLE,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">
        <a href="#main" className="skip-link">跳到主要内容</a>
        <div className="app-shell">
          <div className="brand-row">
            <Link href="/assistant" className="brand" aria-label={APP_NAME + "首页"}>
              <span className="brand-mark" aria-hidden="true" />
              {APP_NAME}
            </Link>
            <MainNav />
          </div>
          {children}
        </div>
      </body>
    </html>
  );
}
