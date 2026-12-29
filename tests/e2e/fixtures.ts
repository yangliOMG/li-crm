import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { VisitDTO } from "@/types/visit";

if (!process.env.TEST_DATABASE_URL) {
  throw new Error("请设置 TEST_DATABASE_URL，使用单独的本机测试库（库名以 _test 结尾）。");
}

type Fixtures = {
  prefix: string;
  create: (fields?: Partial<VisitDTO>) => Promise<VisitDTO>;
};

export const test = base.extend<Fixtures>({
  prefix: async ({ request }, use) => {
    const prefix = "样例" + randomUUID().slice(0, 8);
    await use(prefix);
    const result = await request.get("/api/visits", { params: { q: prefix, pageSize: 100 } });
    const { items } = await result.json() as { items: VisitDTO[] };
    for (const visit of items) {
      if (visit.shopName.startsWith(prefix)) {
        const params = visit.order ? { confirmOrderId: visit.order.id, expectedUpdatedAt: visit.updatedAt } : undefined;
        const removed = await request.delete("/api/visits/" + visit.id, { params });
        expect(removed.ok()).toBe(true);
      }
    }
  },
  create: async ({ request, prefix }, use) => {
    await use(async (fields = {}) => {
      const result = await request.post("/api/visits", {
        data: { intentLevel: 3, order: fields.intentLevel === 5 ? {
          prepaidAmount: "0", totalAmount: "100", quantity: 1, products: [{ productionDate: "2027-01-01" }],
        } : undefined, ...fields, shopName: prefix + (fields.shopName ?? "便利店") },
      });
      expect(result.status()).toBe(201);
      return (await result.json()).item;
    });
  },
});

export { expect };
