import { redirect } from "next/navigation";
import { parseFilters, withFilters, type PageParams } from "@/lib/visit-filters";

// 旧版分享的筛选和地图链接仍指向拜访总览。
const visitParams = ["q", "intent", "from", "to", "page", "sort", "view"];

export default async function HomePage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const params = await searchParams;
  if (visitParams.some((key) => params[key] !== undefined)) {
    redirect(withFilters("/visits", parseFilters(params)));
  }
  redirect("/assistant");
}
