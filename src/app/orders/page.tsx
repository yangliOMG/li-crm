import OrderList from "@/components/OrderList";

export const metadata = { title: "订单信息查询" };

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return <OrderList query={await searchParams} />;
}
