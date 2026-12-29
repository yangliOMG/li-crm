import type { Prisma } from "@prisma/client";
import { ACCEPTED, dateKey, productionDay } from "@/lib/order";
import type { OrderInput } from "@/lib/order-input";

export const orderDetails = {
  include: { products: { orderBy: { position: "asc" } } },
} satisfies Prisma.SalesOrderDefaultArgs;

type StoredOrder = Prisma.SalesOrderGetPayload<typeof orderDetails>;

export function orderDTO(order: StoredOrder) {
  return {
    id: order.id, visitId: order.visitId,
    totalAmount: order.totalAmount.toFixed(2),
    prepaidAmount: order.prepaidAmount.toFixed(2),
    salesNotes: order.salesNotes,
    productionNotes: order.productionNotes,
    afterSalesNotes: order.afterSalesNotes,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(), updatedAt: order.updatedAt.toISOString(),
    quantity: order.products.length,
    products: order.products.map(({ position, name, productionDate }) =>
      ({ position, name, productionDate: dateKey(productionDate) })),
  };
}

export type OrderDTO = ReturnType<typeof orderDTO>;

export function orderData(input: OrderInput) {
  const { products, totalAmount, prepaidAmount, salesNotes, productionNotes, afterSalesNotes } = input;
  return {
    totalAmount, prepaidAmount, salesNotes, productionNotes, afterSalesNotes,
    products: {
      createMany: { data: products.map(({ name, productionDate }, index) => ({
        position: index + 1, name, productionDate: productionDay(productionDate),
      })) },
    },
  };
}

export class OrderError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
  response() { return Response.json({ error: this.message }, { status: this.status }); }
}

// 拜访与订单共用拜访的 updatedAt。每次写入先锁定拜访行，版本只前进不后退。
export function nextRevision(previous?: Date) {
  return new Date(Math.max(Date.now(), (previous?.getTime() ?? 0) + 1));
}

export async function syncOrder(
  tx: Prisma.TransactionClient,
  visit: { id: string; intentLevel: number; order: StoredOrder | null },
  input: OrderInput | undefined,
  previous?: Date,
) {
  const current = visit.order;
  if (visit.intentLevel !== ACCEPTED) {
    if (current) throw new OrderError("已有订单的拜访不能更改意愿档位");
    if (input) throw new OrderError("只有明确接受的拜访才能下单");
    return;
  }
  if (!input) {
    if (!current) throw new OrderError("明确接受后请填写订单信息");
    return;
  }

  const data = orderData(input);
  if (!current) {
    await tx.salesOrder.create({ data: { ...data, visitId: visit.id } });
    return;
  }
  if (current.deliveredAt) throw new OrderError("订单已交付，不能修改金额或排期", 409);
  if (!previous) throw new OrderError("请刷新订单后再编辑", 409);
  if (input.afterSalesNotes !== undefined && input.afterSalesNotes !== current.afterSalesNotes) {
    throw new OrderError("交付后请通过售后服务修改售后备注", 409);
  }
  // 单独修改金额或备注时不改动已排好的产品行。
  const reschedule = input.products.length !== current.products.length || current.products.some((row, index) => {
    const product = input.products[index];
    return row.name !== (product.name ?? null) || dateKey(row.productionDate) !== product.productionDate;
  });
  await tx.salesOrder.update({
    where: { id: current.id },
    data: { ...data, products: reschedule ? { deleteMany: {}, ...data.products } : undefined },
  });
}
