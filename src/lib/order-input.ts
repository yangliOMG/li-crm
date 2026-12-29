import { z } from "zod";
import { MAX_PRODUCTS, MONEY, remainingAmount } from "@/lib/order";

function amount(label: string) {
  const message = "请填写有效的" + label + "，最多两位小数";
  return z.union([z.string(), z.number().finite()], {
    errorMap: () => ({ message }),
  }).transform((value) => String(value).trim()).pipe(z.string().regex(MONEY, message));
}

const note = z.string().trim().max(2000, "备注不能超过 2000 字").transform((s) => s || null).nullable();
const product = z.object({
  name: z.string().trim().max(120, "开发内容不能超过 120 字").transform((s) => s || null).nullish(),
  productionDate: z.string({ required_error: "请填写每件产品的生产日期" })
    .date("生产日期无效").refine((s) => !s.startsWith("0000"), "生产日期无效"),
}).strict();

export const orderSchema = z.object({
  totalAmount: amount("总金额").refine((v) => Number(v) > 0, "总金额必须大于 0"),
  prepaidAmount: amount("预付金额"),
  quantity: z.number({ required_error: "请填写销售产品数量" })
    .int("销售产品数量必须是整数").min(1, "至少销售一件产品").max(MAX_PRODUCTS, "单笔订单产品数量过多"),
  products: z.array(product, { required_error: "请填写产品排期" }).max(MAX_PRODUCTS),
  salesNotes: note.optional(),
  productionNotes: note.optional(),
  afterSalesNotes: note.optional(),
}).strict("订单包含无法修改的字段").superRefine((order, ctx) => {
  if (Number(remainingAmount(order.totalAmount, order.prepaidAmount)) < 0) {
    ctx.addIssue({ code: "custom", path: ["prepaidAmount"], message: "预付金额不能超过总金额" });
  }
  if (order.products.length !== order.quantity) {
    ctx.addIssue({ code: "custom", path: ["products"], message: "排期数量必须与销售产品数量一致" });
  }
});

const expectedUpdatedAt = z.string({ required_error: "缺少订单版本，请刷新后重试" })
  .datetime({ offset: true, message: "订单版本无效" }).pipe(z.coerce.date());

export const orderActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("deliver"), expectedUpdatedAt }).strict(),
  z.object({ action: z.literal("afterSales"), afterSalesNotes: note, expectedUpdatedAt }).strict(),
]);

export type OrderInput = z.infer<typeof orderSchema>;
