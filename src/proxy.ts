import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, isAccessEnabled, safeNextPath, verifyToken } from "@/lib/access";

/**
 * 访问口令拦截。
 *
 * Next.js 16 里 middleware 文件约定已弃用、改名 proxy（默认 Node.js runtime）。
 *
 * 放行的只有三样：登录页本身、登录接口、Next 的静态产物。
 * 其余全部要会话 —— 包括 /api/photos（门头照片含商户信息）和
 * /api/tmap-service（它带着腾讯地图 key，放开等于把 key 送人）。
 */
export function proxy(request: NextRequest) {
  // 没设口令就完全不拦，本地开发和端到端测试保持原样
  if (!isAccessEnabled()) return NextResponse.next();

  const { pathname } = request.nextUrl;

  if (
    pathname === "/login" ||
    pathname === "/api/access" ||
    // 图标要放行，否则浏览器标签页和书签图标会带着 307
    pathname === "/icon.svg" ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/_next/")
  ) {
    return NextResponse.next();
  }

  if (verifyToken(request.cookies.get(ACCESS_COOKIE)?.value)) {
    return NextResponse.next();
  }

  // 接口返回 401 而不是跳转：前端 fetch 拿到 HTML 登录页会报 JSON 解析错误
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "需要先输入访问口令" }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  // 只保留路径，丢掉 query 里的敏感内容
  url.search = "";
  url.searchParams.set("next", safeNextPath(pathname));
  return NextResponse.redirect(url);
}
