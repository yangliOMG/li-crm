import { listOrders, orderFilters } from "@/lib/order-query";

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return Response.json(await listOrders(orderFilters(params)));
}
