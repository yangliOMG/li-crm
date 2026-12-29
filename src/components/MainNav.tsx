"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarRange, Headset, MapPinned, ReceiptText, Sparkles } from "lucide-react";
import styles from "./MainNav.module.css";

const items = [
  { href: "/assistant", title: "AI 助手", icon: Sparkles },
  { href: "/visits", title: "拜访总览", icon: MapPinned },
  { href: "/orders", title: "订单信息查询", icon: ReceiptText },
  { href: "/schedule", title: "开发日期表", icon: CalendarRange },
  { href: "/after-sales", title: "售后服务", icon: Headset },
];

export default function MainNav() {
  const pathname = usePathname();
  if (pathname === "/login") return null;
  return (
    <nav aria-label="业务菜单" className={styles.nav}>
      {items.map(({ href, title, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}>
            <Icon size={17} />{title}
          </Link>
        );
      })}
    </nav>
  );
}
