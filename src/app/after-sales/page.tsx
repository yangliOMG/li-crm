import OrderList from "@/components/OrderList";

export const metadata = { title: "售后服务" };

export default async function AfterSalesPage({ searchParams }: PageProps<"/after-sales">) {
  return <OrderList query={await searchParams} service />;
}
