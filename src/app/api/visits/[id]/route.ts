import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findVisit, visitDetails, visitDTO } from "@/lib/visit-query";
import { parseOrderId } from "@/lib/order";
import { nextRevision, OrderError, syncOrder } from "@/lib/order-store";
import { updateVisitSchema, validationError, visitVersion } from "@/lib/visit-input";
import { withVisitInput } from "@/lib/visit-request";
import { cleanUnusedPhotos, syncPhotos } from "@/lib/visit-photos";

type Context = { params: Promise<{ id: string }> };

function notFound() {
  return Response.json({ error: "记录不存在或已删除" }, { status: 404 });
}

function isMissing(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

async function missingOrUpdated(id: string, version?: Date) {
  if (version && await prisma.visit.count({ where: { id } })) {
    return Response.json({ error: "记录已被更新，请先核对最新内容再操作" }, { status: 409 });
  }
  return notFound();
}

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const item = await findVisit(id);
  return item ? Response.json({ item: visitDTO(item) }) : notFound();
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  return withVisitInput(request, updateVisitSchema, async ({ photos, order, expectedUpdatedAt, ...fields }) => {
    try {
      const { item, stale } = await prisma.$transaction(async (tx) => {
        // 校验版本和写入是同一次操作。只改照片也需要更新版本。
        const current = await tx.visit.update({
          where: { id, updatedAt: expectedUpdatedAt },
          data: { ...fields, updatedAt: nextRevision(expectedUpdatedAt) },
          include: visitDetails,
        });
        await syncOrder(tx, current, order, expectedUpdatedAt);
        if (!photos && !order) return { item: current, stale: [] };
        const stale = photos ? await syncPhotos(tx, id, current.photos, photos) : [];
        const item = await tx.visit.findUniqueOrThrow({
          where: { id }, include: visitDetails,
        });
        return { item, stale };
      });
      await cleanUnusedPhotos(stale);
      return Response.json({ item: visitDTO(item) });
    } catch (error) {
      if (error instanceof OrderError) return error.response();
      if (!isMissing(error)) throw error;
      return missingOrUpdated(id, expectedUpdatedAt);
    }
  });
}

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params;
  const params = new URL(request.url).searchParams;
  const version = visitVersion.safeParse(params.get("expectedUpdatedAt") ?? undefined);
  const orderId = parseOrderId(params.get("confirmOrderId") ?? "");
  if (!version.success) return validationError(version.error);
  if (params.has("confirmOrderId") && (!orderId || !version.data)) {
    return Response.json({ error: "请刷新并确认关联订单后再删除" }, { status: 409 });
  }
  try {
    const visit = await prisma.visit.delete({
      where: { id, updatedAt: version.data, order: orderId ? { is: { id: orderId } } : null },
      select: { photos: { select: { filename: true } } },
    });
    await cleanUnusedPhotos(visit.photos.map((p) => p.filename));
    return Response.json({ ok: true });
  } catch (error) {
    if (isMissing(error)) {
      if (!orderId && await prisma.salesOrder.count({ where: { visitId: id } })) {
        return Response.json({ error: "请确认是否同时删除订单和排期" }, { status: 409 });
      }
      return missingOrUpdated(id, version.data);
    }
    throw error;
  }
}
