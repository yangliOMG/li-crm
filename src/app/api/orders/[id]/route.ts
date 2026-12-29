import { Prisma } from "@prisma/client";
import { parseOrderId } from "@/lib/order";
import { findOrder } from "@/lib/order-query";
import { orderActionSchema } from "@/lib/order-input";
import { OrderError, nextRevision } from "@/lib/order-store";
import { prisma } from "@/lib/prisma";
import { validationError } from "@/lib/visit-input";

type Context = { params: Promise<{ id: string }> };

function missing() {
  return Response.json({ error: "订单不存在或已删除" }, { status: 404 });
}

export async function GET(_request: Request, context: Context) {
  const id = parseOrderId((await context.params).id);
  const item = id && await findOrder(id);
  return item ? Response.json({ item }) : missing();
}

export async function PATCH(request: Request, context: Context) {
  const id = parseOrderId((await context.params).id);
  if (!id) return missing();
  const parsed = orderActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);
  const input = parsed.data;
  const order = await prisma.salesOrder.findUnique({ where: { id }, select: { visitId: true } });
  if (!order) return missing();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.visit.update({
        where: { id: order.visitId, updatedAt: input.expectedUpdatedAt },
        data: { updatedAt: nextRevision(input.expectedUpdatedAt) },
      });
      const deliver = input.action === "deliver";
      const { count } = await tx.salesOrder.updateMany({
        where: { id, deliveredAt: deliver ? null : { not: null } },
        data: deliver ? { deliveredAt: new Date() } : { afterSalesNotes: input.afterSalesNotes },
      });
      if (!count) {
        throw new OrderError(deliver ? "该订单已交付" : "订单交付后才能修改售后备注", 409);
      }
    });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof OrderError) return error.response();
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return Response.json({ error: "订单已更新或已删除，请刷新后重试" }, { status: 409 });
    }
    throw error;
  }
}
