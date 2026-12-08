import { z } from "zod";

export const today = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export const monthOf = (date = today()) => date.slice(0, 7);
export const shiftMonth = (month: string, offset: number) => {
  const [year, part] = month.split("-").map(Number);
  const value = year * 12 + part - 1 + offset;
  return `${Math.floor(value / 12)}-${String((value % 12) + 1).padStart(2, "0")}`;
};
export const daysIn = (month: string) =>
  new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  ).getUTCDate();
export const monthLabel = (month: string) =>
  `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`;
export const money = (amount: number) =>
  new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(amount);
export const percent = (n: number) => `${n.toFixed(1)}%`;
export const stamp = () => new Date().toISOString();
export const safeInt = (n: number) => {
  if (!Number.isSafeInteger(n)) throw new Error("金額超出可計算範圍");
  return n;
};
export function readAmount(raw: string) {
  const value = raw.normalize("NFKC").trim();
  if (!/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(value))
    throw new Error("請輸入有效的整數金額");
  const amount = safeInt(Number(value.replaceAll(",", "")));
  if (!amount) throw new Error("金額不可為零");
  return amount;
}
const validMonth = (s: string) => /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(s);
const validDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  validMonth(monthOf(s)) &&
  Number(s.slice(8)) >= 1 &&
  Number(s.slice(8)) <= daysIn(monthOf(s)) &&
  s <= today();
export const monthSchema = z.string().refine(validMonth, "月份格式錯誤");
export const dateSchema = z.string().refine(validDate, "日期無效或晚於今天");
const id = z.string().uuid();
const timestamp = z.iso.datetime();
const title = z.string().trim().min(1, "請填寫名稱").max(120);
const note = z.string().max(1000);
export const positive = z.number().int().positive();
export const iconNames = [
  "Utensils",
  "Shirt",
  "Sparkles",
  "Gem",
  "TrainFront",
  "ShoppingBag",
  "Gamepad2",
  "HeartPulse",
  "Laptop",
  "Plane",
  "Gift",
  "Ellipsis",
  "Coffee",
  "BookOpen",
  "PawPrint",
] as const;
export const fallbackId = "00000000-0000-4000-8000-000000000012";
export const palette = [
  "#DCB479",
  "#D98467",
  "#DC91AA",
  "#A697D8",
  "#88A9DD",
  "#78B8AD",
  "#B49BDE",
  "#7BCEA3",
  "#79B4D1",
  "#D5BE81",
  "#E59B86",
  "#929298",
];
export const crystalCategory = {
  id: "00000000-0000-4000-8000-000000000013",
  name: "水晶周邊",
  icon: "Gem",
  color: "#B49BDE",
  createdAt: stamp(),
  updatedAt: stamp(),
} satisfies Category;
export const categoriesSeed = [
  "飲食外食",
  "服飾穿搭",
  "美妝保養",
  "飾品配件",
  "交通出行",
  "生活用品",
  "娛樂休閒",
  "醫療保健",
  "3C 電子",
  "旅遊住宿",
  "人情送禮",
  "其他支出",
].map((name, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  name,
  icon: iconNames[i],
  color: palette[i],
  createdAt: stamp(),
  updatedAt: stamp(),
}));
const rules = [
  /餐|飯|麵|咖啡|早餐|午餐|晚餐|飲料|便當|貝果|蛋糕/i,
  /衣|褲|鞋|襪|pazzo|裙/i,
  /保養|彩妝|口紅|面膜|乳液/i,
  /吊飾|耳環|項鍊|戒指|手鍊/i,
  /捷運|公車|計程|油費|車票|uber/i,
  /衛生紙|日用|清潔|洗衣/i,
  /電影|遊戲|展覽|演唱會/i,
  /診|醫|藥|掛號/i,
  /手機|耳機|電腦|充電|3c/i,
  /旅館|住宿|機票|飯店/i,
  /禮|紅包/i,
];
export const suggest = (
  name: string,
  entries: Entry[],
  categories: Category[],
  aliases: Record<string, string> = {},
) =>
  entries
    .filter(
      (e) => !e.deletedAt && e.name.toLowerCase() === name.trim().toLowerCase(),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.categoryId ??
  ((key) => categories.find((c) => c.id === (aliases[key] ?? key))?.id)(
    categoriesSeed[rules.findIndex((rule) => rule.test(name))]?.id ??
      fallbackId,
  ) ??
  fallbackId;
export const levels = ["黃色", "橘色", "紅色", "嚴重", "緊急", "最高"];
export const alertDefaults = [8000, 5000, 3000, 1000, 500, 100].map(
  (amount, i) => ({
    amount,
    message: [
      "貝狗提醒你，最近要注意花費囉！",
      "貝狗的錢包開始變瘦了！",
      "先忍住，貝狗需要休息一下。",
      "貝狗正式進入省錢模式！",
      "救救貝狗的錢包！",
      "貝狗快沒錢買貝果了！",
    ][i],
  }),
);
export const alertSchema = z
  .array(z.object({ amount: positive, message: title }))
  .length(6)
  .refine(
    (list) => list.every((v, i) => !i || v.amount < list[i - 1].amount),
    "六個門檻須由大到小且不得相等",
  );
export type Alerts = z.infer<typeof alertSchema>;
export const levelOf = (remaining: number, alerts: Alerts) =>
  alerts.reduce((level, a, i) => (remaining < a.amount ? i + 1 : level), 0);
export const categorySchema = z.object({
  id,
  name: title,
  icon: z.enum(iconNames),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export const entryInput = z.object({
  date: dateSchema,
  amount: z
    .number()
    .int()
    .refine((x) => x !== 0, "金額不可為零"),
  name: title,
  categoryId: id,
  note,
  refundOfId: id.optional(),
});
export const entrySchema = entryInput
  .extend({
    id,
    month: monthSchema,
    wishlistId: id.optional(),
    operationId: id,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: timestamp.optional(),
  })
  .refine((e) => e.month === monthOf(e.date), "交易月份與日期不一致");
export const wishInput = z.object({
  name: title,
  estimatedAmount: positive,
  categoryId: id.optional(),
  url: z
    .string()
    .max(2048)
    .refine((s) => {
      try {
        return ["http:", "https:"].includes(new URL(s).protocol);
      } catch {
        return false;
      }
    }, "網址須為 http 或 https")
    .optional(),
  note,
});
export const wishSchema = wishInput.extend({
  id,
  status: z.enum(["wanted", "bought", "abandoned"]),
  transactionId: id.optional(),
  abandonedAt: dateSchema.optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export const settingSchema = z.discriminatedUnion("key", [
  z.object({ key: z.literal("onboarding"), value: z.boolean() }),
  z.object({ key: z.literal("alerts"), value: alertSchema }),
  z.object({ key: z.literal("schemaVersion"), value: z.literal(1) }),
  z.object({ key: z.literal("rules"), value: z.record(z.string(), id) }),
]);
export const dataSchema = z.object({
  settings: z.array(settingSchema),
  budgetDefaults: z.array(
    z.object({ effectiveMonth: monthSchema, amount: positive }),
  ),
  budgets: z.array(
    z.object({ month: monthSchema, amount: positive, updatedAt: timestamp }),
  ),
  categories: z.array(categorySchema),
  transactions: z.array(entrySchema),
  wishlist: z.array(wishSchema),
  alertState: z.array(
    z.object({
      month: monthSchema,
      lastLevel: z.number().int().min(0).max(6),
      updatedAt: timestamp,
    }),
  ),
});
export type Data = z.infer<typeof dataSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type EntryInput = z.infer<typeof entryInput>;
export type Category = z.infer<typeof categorySchema>;
export type Wish = z.infer<typeof wishSchema>;
export type WishInput = z.infer<typeof wishInput>;
export const budgetFor = (data: Data, month: string) =>
  data.budgets.find((b) => b.month === month)?.amount ??
  data.budgetDefaults
    .filter((b) => b.effectiveMonth <= month)
    .sort((a, b) => b.effectiveMonth.localeCompare(a.effectiveMonth))[0]
    ?.amount ??
  20000;
export const alertsFor = (d: Data) =>
  d.settings.find((s) => s.key === "alerts")?.value ?? alertDefaults;
export function totals(entries: Entry[]) {
  let spent = 0,
    refunds = 0,
    count = 0;
  for (const e of entries) {
    if (e.deletedAt) continue;
    if (e.amount > 0) {
      spent = safeInt(spent + e.amount);
      count++;
    } else refunds = safeInt(refunds - e.amount);
  }
  return { spent, refunds, count, net: spent - refunds };
}
export function monthStats(data: Data, month: string, date = today()) {
  const entries = data.transactions.filter(
    (e) => !e.deletedAt && e.month === month,
  );
  const budget = budgetFor(data, month),
    summary = totals(entries);
  const remaining = safeInt(budget - summary.net);
  const current = month === monthOf(date),
    days = daysIn(month);
  const elapsed = current ? Number(date.slice(8)) : days;
  return {
    ...summary,
    entries,
    budget,
    remaining,
    usage: (summary.net / budget) * 100,
    current,
    days,
    elapsed,
    daily: current
      ? Math.max(0, Math.floor(remaining / (days - elapsed + 1)))
      : null,
    level: levelOf(remaining, alertsFor(data)),
    fast: current && summary.net / budget > elapsed / days,
    estimate: (summary.net / elapsed) * days,
  };
}
export function parseLine(raw: string): {
  amount: string;
  name: string;
  error?: string;
} {
  const line = raw
    .normalize("NFKC")
    .trim()
    .replace(/^(?:花費|支出|退款)\s*:?\s*/, "");
  const match = line.match(
    /^(?:NT\$|\$)?\s*([-+]?(?:\d{1,3}(?:,\d{3})+|\d+))(\s*,\s*|\s+)(\S.*)$/i,
  );
  if (
    !match ||
    /^[.,]/.test(match[3]) ||
    (match[2] === "," && /^\d/.test(match[3]))
  )
    return { amount: "", name: raw.trim(), error: "請確認金額與名稱" };
  const name = match[3].trim();
  const amount =
    raw.trim().startsWith("退款") && !match[1].startsWith("-")
      ? "-" + match[1].replace(/^\+/, "")
      : match[1];
  try {
    readAmount(amount);
  } catch {
    return { amount, name, error: "請修正金額" };
  }
  return {
    amount,
    name,
    error: /\b\d{1,4}[/.\-]\d{1,2}(?:[/.\-]\d{1,2})?\b/.test(name)
      ? "請確認日期"
      : undefined,
  };
}
export function message(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? "欄位格式不正確";
  if (error instanceof Error) {
    if (error.name === "QuotaExceededError")
      return "裝置儲存空間不足，請釋放空間後重試";
    return error.message;
  }
  return "操作失敗，請再試一次";
}
