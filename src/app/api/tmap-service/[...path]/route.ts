import { NextRequest } from "next/server";
import { proxyToTencentMap } from "@/lib/tmap-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  return proxyToTencentMap(request.nextUrl, path);
}
