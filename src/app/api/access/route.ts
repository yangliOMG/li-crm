import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE,
  WRONG_PASSWORD,
  checkPassword,
  isAccessEnabled,
  issueToken,
  safeNextPath,
} from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 登录：口令正确就下发 HttpOnly 签名 Cookie */
export async function POST(request: NextRequest) {
  if (!isAccessEnabled()) {
    return NextResponse.json({ error: "未设置访问口令" }, { status: 400 });
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "请求格式不正确" }, { status: 400 });
  }

  if (!checkPassword(password)) {
    // 不返回具体原因，也不区分长度，避免被用来探测口令
    return NextResponse.json({ error: WRONG_PASSWORD }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ACCESS_COOKIE, issueToken(), {
    httpOnly: true,
    sameSite: "lax",
    // 隧道走 HTTPS；本地 http://localhost 下设 true 会导致 Cookie 写不进去
    secure: request.nextUrl.protocol === "https:",
    maxAge: ACCESS_MAX_AGE,
    path: "/",
  });
  return response;
}

/** 登出：清掉 Cookie */
export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({
    ok: true,
    next: safeNextPath(request.nextUrl.searchParams.get("next")),
  });
  response.cookies.delete(ACCESS_COOKIE);
  return response;
}
