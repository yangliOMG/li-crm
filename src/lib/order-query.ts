import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseOrderId, productionDay, shiftDate, SCHEDULE_DAYS } from "@/lib/order";
import { orderDetails, orderDTO } from "@/lib/order-store";
import { type PageParams, PAGE_SIZE, positiveInt } from "@/lib/visit-filters";
import { dayString } from "@/lib/visit-time";

const customer = {
  id: true, shopName: true, address: true, contactName: true, contactPhone: true,
  salesperson: true, visitedAt: true, updatedAt: true,
} satisfies Prisma.VisitSelect;

export async function findOrder(id: number) {
  const order = await prisma.salesOrder.findUnique({
    where: { id }, include: { ...orderDetails.include, visit: { select: customer } },
  });
  return order && { ...orderDTO(order), visit: order.visit };
}

function field(params: PageParams, name: string) {
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value)?.trim() || "";
}

export function orderFilters(params: PageParams, service = false) {
  const status = field(params, "status");
  return {
    q: field(params, "q").slice(0, 120),
    page: positiveInt(field(params, "page"), 1),
    status: service ? "delivered" : status === "pending" || status === "delivered" ? status : "all",
  } as const;
}

export type OrderFilters = ReturnType<typeof orderFilters>;

export function orderLink(path: string, filters: OrderFilters, origin?: "orders" | "service") {
  const params = new URLSearchParams();
  if (origin === "service") params.set("source", "service");
  if (filters.q) params.set("q", filters.q);
  if (filters.status !== "all" && origin !== "service" && path !== "/after-sales") {
    params.set("status", filters.status);
  }
  if (filters.page > 1) params.set("page", String(filters.page));
  return params.size ? path + "?" + params : path;
}

// 在详情与编辑页之间只传递已校验的筛选参数，保留来时的日期窗口或页码。
export function orderPageLink(path: string, query: PageParams, editing = false) {
  const service = query.source === "service";
  const link = query.source === "schedule"
    ? path + "?source=schedule&start=" + scheduleStart(query)
    : orderLink(path, orderFilters(query, service), service ? "service" : "orders");
  return editing ? link + (link.includes("?") ? "&" : "?") + "fromOrder=1" : link;
}

export async function listOrders({ status, q, page: requested }: OrderFilters, service = false) {
  const where: Prisma.SalesOrderWhereInput = {};
  if (status === "pending") where.deliveredAt = null;
  if (service || status === "delivered") where.deliveredAt = { not: null };
  if (q) {
    const match = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    const id = parseOrderId(q.replace(/^DD/i, ""));
    where.OR = [
      { visit: { OR: [{ shopName: match }, { contactName: match }, { contactPhone: match }, { salesperson: match }] } },
      { products: { some: { name: match } } },
      ...(id ? [{ id }] : []),
    ];
  }
  return prisma.$transaction(async (tx) => {
    const { _count: total, _sum } = await tx.salesOrder.aggregate({
      where, _count: true, _sum: { prepaidAmount: true, totalAmount: true },
    });
    const page = Math.max(1, Math.min(requested, Math.ceil(total / PAGE_SIZE)));
    const rows = total ? await tx.salesOrder.findMany({
      where,
      orderBy: service ? [{ deliveredAt: "desc" }, { id: "desc" }] : [{ id: "desc" }],
      skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      include: {
        visit: { select: customer },
        _count: { select: { products: true } },
        products: { take: 1, orderBy: [{ productionDate: "asc" }, { position: "asc" }] },
      },
    }) : [];
    const items = rows.map(({ _count, ...row }) => {
      const { products, ...order } = orderDTO(row);
      return { ...order, quantity: _count.products, firstProduct: products[0], visit: row.visit };
    });
    return {
      items, total, page, pageSize: PAGE_SIZE,
      totalAmount: _sum.totalAmount?.toFixed(2) ?? "0.00",
      prepaidAmount: _sum.prepaidAmount?.toFixed(2) ?? "0.00",
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function scheduleStart(params: PageParams) {
  const date = field(params, "start");
  return date >= "0001-01-01" && date <= "9999-12-25" && z.string().date().safeParse(date).success
    ? date : dayString(new Date());
}

export function scheduleProducts(start: string) {
  return prisma.orderProduct.findMany({
    where: { productionDate: {
      gte: productionDay(start), lte: productionDay(shiftDate(start, SCHEDULE_DAYS - 1)),
    } },
    orderBy: [{ productionDate: "asc" }, { orderId: "asc" }, { position: "asc" }],
    include: { order: { select: {
      deliveredAt: true, productionNotes: true, visit: { select: { shopName: true, salesperson: true } },
      _count: { select: { products: true } },
    } } },
  });
}
