import { NextResponse } from "next/server";
import { isKeyConfigured } from "@/lib/tmap-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 供前端在加载腾讯地图 SDK 之前探测 key 是否已配置。
 *
 * 没有这个接口时，SDK 会先加载成功、再把鉴权请求打到 /api/tmap-service，
 * 代理因缺 key 返回 503，SDK 便反复重试并在控制台刷屏。
 * 前端先问一句，缺 key 就直接放弃加载并给出可执行的提示。
 */
export async function GET() {
  const mode = process.env.NEXT_PUBLIC_TMAP_MODE ?? "proxy";
  const configured =
    mode === "key"
      ? isKeyConfigured(process.env.NEXT_PUBLIC_TMAP_KEY ?? "")
      : isKeyConfigured();

  return NextResponse.json({ mode, configured });
}
