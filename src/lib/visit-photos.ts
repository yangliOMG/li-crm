import type { Photo, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { removeUploads } from "@/lib/uploads";
import type { VisitPhotoInput } from "@/lib/visit-input";

// 调用方已在同一事务中更新拜访记录，持有该行的写锁。只改动发生变化的照片。
export async function syncPhotos(
  tx: Prisma.TransactionClient,
  visitId: string,
  old: Photo[],
  photos: VisitPhotoInput[],
) {
  const existing = new Map(old.map((p) => [p.filename, p]));
  const keep = new Set(photos.map((p) => p.filename));
  const stale = old.filter((p) => !keep.has(p.filename));
  if (stale.length) {
    await tx.photo.deleteMany({ where: { id: { in: stale.map((p) => p.id) } } });
  }

  const additions = photos.filter((p) => !existing.has(p.filename));
  if (additions.length) {
    await tx.photo.createMany({ data: additions.map((p) => ({ ...p, visitId })) });
  }
  for (const { filename, isPrimary } of photos) {
    const previous = existing.get(filename);
    if (previous && previous.isPrimary !== isPrimary) {
      await tx.photo.update({ where: { id: previous.id }, data: { isPrimary } });
    }
  }
  return stale.map((p) => p.filename);
}

// 必须在事务提交之后执行，也要兼容历史上多条记录引用同一文件的情况。
export async function cleanUnusedPhotos(filenames: string[]) {
  if (!filenames.length) return;
  try {
    const refs = await prisma.photo.findMany({
      where: { filename: { in: filenames } },
      select: { filename: true },
    });
    const used = new Set(refs.map((p) => p.filename));
    await removeUploads(filenames.filter((name) => !used.has(name)));
  } catch (error) {
    console.error("清理未引用照片失败", error);
  }
}
