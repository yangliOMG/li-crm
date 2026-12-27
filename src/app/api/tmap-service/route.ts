import { NextRequest } from "next/server";
import { proxyToTencentMap } from "@/lib/tmap-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyToTencentMap(request.nextUrl, []);
}
