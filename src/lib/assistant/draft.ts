import { z } from "zod";
import { ACCEPTED, MAX_PRODUCTS, MONEY } from "@/lib/order";
import { AssistantError } from "./provider";

const text = (length: number) => z.string().trim().max(length).nullish().transform((s) => s || undefined);
const money = z.union([z.string(), z.number().finite()]).transform(String)
  .pipe(z.string().regex(MONEY)).nullish().transform((s) => s ?? undefined);
const date = z.string().date().refine((s) => !s.startsWith("0000")).nullable().transform((s) => s ?? "");

const customer = z.object({
  shopName: text(120), category: text(60), address: text(300),
  contactName: text(60), contactPhone: text(40), salesperson: text(60), notes: text(2000),
}).strict();
const orderFields = z.object({
  totalAmount: money, prepaidAmount: money,
  quantity: z.number().int().min(1).max(MAX_PRODUCTS).nullish().transform((n) => n ?? undefined),
  dates: z.array(date).max(MAX_PRODUCTS).nullish().transform((days) => days ?? []),
  salesNotes: text(2000), productionNotes: text(2000), afterSalesNotes: text(2000),
}).strict();
const prediction = z.object({
  intent: z.enum(["unsupported", "visit", "order"]),
  draft: customer.extend({
    intentLevel: z.number().int().min(1).max(ACCEPTED).nullish(),
    order: orderFields.nullish(),
  }).nullish(),
}).strict();

export type VisitSeed = z.infer<typeof customer> & {
  intentLevel?: number;
  order?: z.infer<typeof orderFields>;
};

export type AssistantResult =
  | { intent: "unsupported" }
  | { intent: "visit" | "order"; draft: VisitSeed };

// 只接收模型回复，不读取用户原文。表单类型由模型返回的 intent 决定。
export function parseAssistantResult(content: string): AssistantResult {
  let result: z.infer<typeof prediction>;
  try {
    result = prediction.parse(JSON.parse(content));
  } catch {
    throw new AssistantError("在线模型未返回有效的录入信息，请重试或手动录入。");
  }
  const { intent, draft } = result;
  if (intent === "unsupported") return { intent };

  const { order, intentLevel, ...fields } = draft ?? {};
  if (intent === "visit") {
    // 表单中的「明确接受」会开启订单，单独的陌拜不能携带订单字段。
    return { intent, draft: { ...fields, intentLevel: intentLevel === ACCEPTED ? undefined : intentLevel ?? undefined } };
  }
  if (order?.quantity && order.dates.length > order.quantity) {
    throw new AssistantError("识别到的排期多于产品数量，请核对数量和日期后重试。");
  }
  return { intent, draft: { ...fields, intentLevel: ACCEPTED, order: order ?? { dates: [] } } };
}
