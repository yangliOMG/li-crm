/**
 * 陌拜意愿五档。
 * 档位文案集中在这里，改文案不需要动数据库和接口。
 */
export const INTENT_LEVELS = [
  {
    level: 1,
    key: "none",
    label: "完全没意向",
    short: "无意向",
    desc: "明确拒绝，不愿再沟通",
    tone: "stone",
  },
  {
    level: 2,
    key: "cold",
    label: "态度冷淡",
    short: "冷淡",
    desc: "敷衍应对，暂时没兴趣",
    tone: "slate",
  },
  {
    level: 3,
    key: "warm",
    label: "有点兴趣",
    short: "感兴趣",
    desc: "愿意了解，需要再次跟进",
    tone: "amber",
  },
  {
    level: 4,
    key: "hot",
    label: "比较有意向",
    short: "有意向",
    desc: "主动问细节，可以推进报价",
    tone: "orange",
  },
  {
    level: 5,
    key: "accepted",
    label: "明确接受",
    short: "接受",
    desc: "已确认合作，请填写订单信息和产品排期",
    tone: "emerald",
  },
] as const;

export type IntentTone = (typeof INTENT_LEVELS)[number]["tone"];

export function getIntent(level: number) {
  return INTENT_LEVELS.find((item) => item.level === level) ?? INTENT_LEVELS[0];
}

export function isValidIntentLevel(level: unknown): level is number {
  return (
    typeof level === "number" &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= INTENT_LEVELS.length
  );
}
