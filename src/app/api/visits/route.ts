import { prisma } from "@/lib/prisma";
import { parseFilters, PAGE_SIZE, positiveInt } from "@/lib/visit-filters";
import { listVisits, mapPoints, orderedPhotos, visitWhere } from "@/lib/visit-query";
import { createVisitSchema } from "@/lib/visit-input";
import { withVisitInput } from "@/lib/visit-request";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const filters = parseFilters(Object.fromEntries(params));
  const where = visitWhere(filters);
  if (!where) return Response.json({ error: "拜访日期范围无效" }, { status: 400 });

  if (params.get("view") === "map") {
    return Response.json({ points: await mapPoints(where) });
  }

  const pageSize = Math.min(100, positiveInt(params.get("pageSize"), PAGE_SIZE));
  return Response.json(await listVisits(where, filters, pageSize));
}

export async function POST(request: Request) {
  return withVisitInput(request, createVisitSchema, async ({ photos = [], ...fields }) => {
    const item = await prisma.visit.create({
      data: { ...fields, photos: { create: photos } },
      include: { photos: orderedPhotos },
    });
    return Response.json({ item }, { status: 201 });
  });
}
