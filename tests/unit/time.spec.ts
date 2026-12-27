import { expect, test } from "@playwright/test";
import { formatDateTime, toDatetimeLocal } from "@/types/visit";

test("UTC 服务端和移动端使用相同的北京时间", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "UTC";
    expect(formatDateTime("2026-12-31T16:02:03.000Z")).toBe("2027-01-01 00:02");
    expect(toDatetimeLocal("2026-12-31T16:02:03.000Z")).toBe("2027-01-01T00:02");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
