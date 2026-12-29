import { z } from "zod";
import { ACCEPTED } from "@/lib/order";
import { orderSchema } from "@/lib/order-input";
import { isValidLatLng, roundCoord } from "@/lib/geo";
import { isValidIntentLevel } from "@/lib/intent";
import { MAX_PHOTOS, MAX_PHOTO_SIZE } from "@/lib/photo";
import { SAFE_FILENAME } from "@/lib/uploads";

const photo = z.object({
  filename: z.string().regex(SAFE_FILENAME, "照片文件名无效"),
  mimeType: z.string().max(100),
  size: z.number().int().positive().max(MAX_PHOTO_SIZE),
  isPrimary: z.boolean().optional(),
});

const photos = z.array(photo).max(MAX_PHOTOS, "最多保存 12 张照片")
  .refine((rows) => new Set(rows.map((p) => p.filename)).size === rows.length, "请勿重复添加同一张照片")
  .transform((rows) => {
    const primary = Math.max(0, rows.findIndex((p) => p.isPrimary));
    return rows.map((p, i) => ({ ...p, isPrimary: i === primary }));
  });

const text = (label: string, max: number) =>
  z.string().trim().max(max, label + "最多 " + max + " 字").transform((s) => s || null).nullish();
const instant = z.string().datetime({ offset: true, message: "时间格式无效" }).pipe(z.coerce.date());
const fields = z.object({
  shopName: z.string({ required_error: "请填写店名" }).trim().min(1, "请填写店名").max(120, "店名最多 120 字"),
  category: text("行业", 60),
  address: text("地址", 300),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  intentLevel: z.number({ required_error: "请选择意愿" }).refine(isValidIntentLevel, "意愿档位无效"),
  contactName: text("联系人", 60),
  contactPhone: text("电话", 40),
  notes: text("备注", 2000),
  salesperson: text("业务员", 60),
  visitedAt: instant.optional(),
  photos: photos.optional(),
  order: orderSchema.optional(),
});

function normalizeLocation<T extends { latitude?: number | null; longitude?: number | null }>(
  data: T, ctx: z.RefinementCtx,
) {
  const { latitude, longitude } = data;
  if (latitude === undefined && longitude === undefined) return data;
  if (latitude === null && longitude === null) return data;
  if (latitude == null || longitude == null || !isValidLatLng(latitude, longitude)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom, path: ["latitude"],
      message: latitude == null || longitude == null ? "请同时填写或清空经纬度" : "坐标超出有效范围",
    });
    return z.NEVER;
  }
  return { ...data, latitude: roundCoord(latitude), longitude: roundCoord(longitude) };
}

export const visitVersion = instant.optional();
export const createVisitSchema = fields
  .refine((data) => data.intentLevel !== ACCEPTED || !!data.order, "明确接受后请填写订单信息")
  .refine((data) => !data.order || data.intentLevel === ACCEPTED, "只有明确接受的拜访才能下单")
  .transform(normalizeLocation);
export const updateVisitSchema = fields.partial()
  .extend({ expectedUpdatedAt: visitVersion })
  .refine((data) => Object.keys(data).some((key) => key !== "expectedUpdatedAt"), "没有可更新的内容")
  .transform(normalizeLocation);

export type VisitPhotoInput = z.infer<typeof photos>[number];

export function validationError(error: z.ZodError) {
  return Response.json({ error: error.issues[0].message, issues: error.flatten() }, { status: 400 });
}

export function invalidPhoto() {
  return Response.json({ error: "照片文件缺失或格式不符，请移除后重新选择" }, { status: 400 });
}
