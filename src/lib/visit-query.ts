import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { orderDetails, orderDTO } from "@/lib/order-store";
import { DAY_MS, dayString, startOfDay } from "@/lib/visit-time";
import { PAGE_SIZE, type VisitFilters } from "@/lib/visit-filters";

const date = z.string().date();
const timestamp = z.string().datetime({ offset: true });

function dateBoundary(value: string, end = false) {
  if (!value) return undefined;
  if (date.safeParse(value).success) {
    const day = startOfDay(value);
    return end ? new Date(day.getTime() + DAY_MS - 1) : day;
  }
  if (!timestamp.safeParse(value).success || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value);
}

export function visitWhere({ q, intents, from, to }: VisitFilters): Prisma.VisitWhereInput | null {
  const gte = dateBoundary(from);
  const lte = dateBoundary(to, true);
  if (gte === null || lte === null || (gte && lte && gte > lte)) return null;

  const where: Prisma.VisitWhereInput = {};
  if (q) {
    // PostgreSQL 的 contains 使用 ILIKE，用户搜索的 % 和 _ 应按字面匹配。
    const match = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    where.OR = [{ shopName: match }, { address: match }, { contactName: match }, { contactPhone: match }];
  }
  if (intents.length) where.intentLevel = { in: intents };
  if (gte || lte) where.visitedAt = { gte, lte };
  return where;
}

export const orderedPhotos = {
  orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }, { id: "asc" }],
} satisfies Prisma.PhotoFindManyArgs;

export const visitDetails = { photos: orderedPhotos, order: orderDetails } satisfies Prisma.VisitInclude;

export function findVisit(id: string) {
  return prisma.visit.findUnique({ where: { id }, include: visitDetails });
}

export function visitDTO(visit: Prisma.VisitGetPayload<{ include: typeof visitDetails }>) {
  return {
    ...visit,
    visitedAt: visit.visitedAt.toISOString(),
    createdAt: visit.createdAt.toISOString(),
    updatedAt: visit.updatedAt.toISOString(),
    photos: visit.photos.map(({ id, filename, mimeType, size, isPrimary }) =>
      ({ id, filename, mimeType, size, isPrimary })),
    order: visit.order ? orderDTO(visit.order) : null,
  };
}

type PageQuery = {
  where: Prisma.VisitWhereInput;
  orderBy: Prisma.VisitOrderByWithRelationInput[];
  skip: number;
  take: number;
};

async function paginate<T>(
  where: Prisma.VisitWhereInput, { page: requested, sort }: VisitFilters, pageSize: number,
  find: (tx: Prisma.TransactionClient, args: PageQuery) => Promise<T[]>,
) {
  return prisma.$transaction(async (tx) => {
    const total = await tx.visit.count({ where });
    const page = Math.max(1, Math.min(requested, Math.ceil(total / pageSize)));
    const items = total ? await find(tx, {
      where, orderBy: [{ visitedAt: sort }, { id: sort }],
      skip: (page - 1) * pageSize, take: pageSize,
    }) : [];
    return { items, total, page, pageSize };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function listVisits(where: Prisma.VisitWhereInput, filters: VisitFilters, pageSize: number) {
  return paginate(where, filters, pageSize, (tx, args) =>
    tx.visit.findMany({ ...args, include: { photos: orderedPhotos, order: { select: { id: true, deliveredAt: true } } } }));
}

export function listCards(where: Prisma.VisitWhereInput, filters: VisitFilters) {
  return paginate(where, filters, PAGE_SIZE, (tx, args) => tx.visit.findMany({
    ...args,
    select: {
      id: true, shopName: true, address: true, category: true, intentLevel: true,
      visitedAt: true, contactName: true, salesperson: true,
      photos: { ...orderedPhotos, take: 1, select: { filename: true } },
      _count: { select: { photos: true } },
      order: { select: { id: true, deliveredAt: true } },
    },
  }));
}

export async function mapPoints(where: Prisma.VisitWhereInput) {
  const rows = await prisma.visit.findMany({
    where: { ...where, latitude: { not: null }, longitude: { not: null } },
    select: { id: true, shopName: true, latitude: true, longitude: true, intentLevel: true, visitedAt: true },
    orderBy: [{ visitedAt: "desc" }, { id: "desc" }],
  });
  return rows.map(({ latitude, longitude, visitedAt, ...row }) => ({
    ...row, lat: latitude!, lng: longitude!, visitedAt: visitedAt.toISOString(),
  }));
}

export async function visitStats(now = new Date()) {
  const today = dayString(now);
  const start = startOfDay(today);
  const weekStart = new Date(start.getTime() - 6 * DAY_MS);
  const tomorrow = new Date(start.getTime() + DAY_MS);
  // Prisma 将 UTC 时间写入 timestamp(3)；边界也显式按无时区时间比较，
  // 避免 PostgreSQL 会话时区再次偏移午夜。
  const [summary] = await prisma.$queryRaw<{
    total: number; todayCount: number; weekCount: number; highCount: number;
  }[]>`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE "visitedAt" >= ${start.toISOString()}::timestamp
        AND "visitedAt" < ${tomorrow.toISOString()}::timestamp)::int AS "todayCount",
      count(*) FILTER (WHERE "visitedAt" >= ${weekStart.toISOString()}::timestamp
        AND "visitedAt" < ${tomorrow.toISOString()}::timestamp)::int AS "weekCount",
      count(*) FILTER (WHERE "intentLevel" IN (4, 5))::int AS "highCount"
    FROM "Visit"
  `;
  return { ...summary, today };
}
