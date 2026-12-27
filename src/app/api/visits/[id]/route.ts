import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findVisit, orderedPhotos } from "@/lib/visit-query";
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
  return item ? Response.json({ item }) : notFound();
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  return withVisitInput(request, updateVisitSchema, async ({ photos, expectedUpdatedAt, ...fields }) => {
    try {
      const { item, stale } = await prisma.$transaction(async (tx) => {
        // 校验版本和写入是同一次操作。只改照片也需要更新版本。
        const current = await tx.visit.update({
          where: { id, updatedAt: expectedUpdatedAt },
          data: { ...fields, updatedAt: new Date() },
          include: { photos: orderedPhotos },
        });
        if (!photos) return { item: current, stale: [] };
        const stale = await syncPhotos(tx, id, current.photos, photos);
        const item = await tx.visit.findUniqueOrThrow({
          where: { id }, include: { photos: orderedPhotos },
        });
        return { item, stale };
      });
      await cleanUnusedPhotos(stale);
      return Response.json({ item });
    } catch (error) {
      if (!isMissing(error)) throw error;
      return missingOrUpdated(id, expectedUpdatedAt);
    }
  });
}

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params;
  const version = visitVersion.safeParse(new URL(request.url).searchParams.get("expectedUpdatedAt") ?? undefined);
  if (!version.success) return validationError(version.error);
  try {
    const visit = await prisma.visit.delete({
      where: { id, updatedAt: version.data }, select: { photos: { select: { filename: true } } },
    });
    await cleanUnusedPhotos(visit.photos.map((p) => p.filename));
    return Response.json({ ok: true });
  } catch (error) {
    if (isMissing(error)) return missingOrUpdated(id, version.data);
    throw error;
  }
}
