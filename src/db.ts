import Dexie, { type Table } from "dexie";
import {
  alertDefaults,
  alertSchema,
  categoriesSeed,
  categorySchema,
  crystalCategory,
  dataSchema,
  entryInput,
  fallbackId,
  monthOf,
  monthSchema,
  monthStats,
  positive,
  stamp,
  today,
  wishInput,
  type Alerts,
  type Category,
  type Data,
  type Entry,
  type EntryInput,
  type WishInput,
} from "./domain";

export class LedgerDB extends Dexie {
  settings!: Table<Data["settings"][number], string>;
  budgetDefaults!: Table<Data["budgetDefaults"][number], string>;
  budgets!: Table<Data["budgets"][number], string>;
  categories!: Table<Category, string>;
  transactions!: Table<Entry, string>;
  wishlist!: Table<Data["wishlist"][number], string>;
  alertState!: Table<Data["alertState"][number], string>;
  constructor(name = "beigou") {
    super(name);
    this.version(1).stores({
      settings: "key",
      budgetDefaults: "effectiveMonth",
      budgets: "month",
      categories: "id",
      transactions:
        "id,month,date,categoryId,refundOfId,wishlistId,&operationId,deletedAt",
      wishlist: "id,status",
      alertState: "month",
    });
    this.version(2).upgrade(async (tx) => {
      const categories = tx.table<Category, string>("categories");
      const existing = await categories.toArray();
      if (existing.some(({ id, name }) => id === crystalCategory.id || name === crystalCategory.name)) return;
      await categories.add(crystalCategory);
    });
    this.on("populate", async (tx) => {
      await tx.table("categories").bulkAdd([...categoriesSeed, crystalCategory]);
      await tx.table("settings").bulkAdd([
        { key: "onboarding", value: false },
        { key: "alerts", value: alertDefaults },
        { key: "schemaVersion", value: 1 },
        { key: "rules", value: {} },
      ]);
    });
  }
  async snapshot(): Promise<Data> {
    return this.transaction("r", this.tables, async () => ({
      settings: await this.settings.toArray(),
      budgetDefaults: await this.budgetDefaults.toArray(),
      budgets: await this.budgets.toArray(),
      categories: (await this.categories.toArray()).sort(
        (a, b) => Number(a.id === fallbackId) - Number(b.id === fallbackId),
      ),
      transactions: await this.transactions.toArray(),
      wishlist: await this.wishlist.toArray(),
      alertState: await this.alertState.toArray(),
    }));
  }
}
export const db = new LedgerDB();

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason);
}
const unique = <T>(rows: T[], key: (row: T) => string) =>
  new Set(rows.map(key)).size === rows.length;
export function validateData(data: Data) {
  check(
    unique(data.settings, (s) => s.key) &&
      data.settings.some((s) => s.key === "onboarding") &&
      data.settings.some((s) => s.key === "alerts") &&
      data.settings.some((s) => s.key === "schemaVersion"),
    "缺少必要設定或設定重複",
  );
  check(
    unique(data.budgets, (b) => b.month) &&
      unique(data.budgetDefaults, (b) => b.effectiveMonth) &&
      unique(data.alertState, (a) => a.month),
    "月份資料重複",
  );
  check(
    unique(data.categories, (c) => c.id) &&
      unique(data.categories, (c) => c.name.toLowerCase()) &&
      unique(data.transactions, (e) => e.id) &&
      unique(data.transactions, (e) => e.operationId) &&
      unique(data.wishlist, (w) => w.id),
    "資料含重複識別碼或分類名稱",
  );
  const categories = new Set(data.categories.map((c) => c.id));
  const entries = new Map(data.transactions.map((e) => [e.id, e]));
  const wishes = new Map(data.wishlist.map((w) => [w.id, w]));
  check(categories.has(fallbackId), "缺少「其他支出」保底分類");
  for (const category of Object.values(
    data.settings.find((s) => s.key === "rules")?.value ?? {},
  ))
    check(categories.has(category), "分類規則指向不存在的分類");
  const refunds = new Map<string, number>();
  for (const entry of data.transactions) {
    check(categories.has(entry.categoryId), "交易分類不存在");
    if (entry.refundOfId) {
      const original = entries.get(entry.refundOfId);
      check(
        entry.amount < 0 &&
          original &&
          original.amount > 0 &&
          entry.date >= original.date,
        "退款須關聯到日期相同或較早的支出",
      );
      if (!entry.deletedAt) {
        check(!original.deletedAt, "原支出有有效退款，請先處理退款");
        const sum = (refunds.get(original.id) ?? 0) - entry.amount;
        check(
          Number.isSafeInteger(sum) && sum <= original.amount,
          "原支出有有效退款，累計退款不可超過原金額",
        );
        refunds.set(original.id, sum);
      }
    }
    if (entry.wishlistId) {
      const wish = wishes.get(entry.wishlistId);
      check(wish && entry.amount > 0, "願望交易關聯錯誤");
      if (!entry.deletedAt)
        check(
          wish.status === "bought" && wish.transactionId === entry.id,
          "此願望已有其他購買狀態，無法復原交易",
        );
    }
  }
  for (const wish of data.wishlist) {
    check(
      !wish.categoryId || categories.has(wish.categoryId),
      "願望分類不存在",
    );
    check(
      (wish.status === "abandoned") === Boolean(wish.abandonedAt),
      "放棄日期與願望狀態不一致",
    );
    if (wish.status === "bought") {
      const entry = wish.transactionId && entries.get(wish.transactionId);
      check(
        entry &&
          entry.wishlistId === wish.id &&
          !entry.deletedAt &&
          entry.amount > 0,
        "已購買願望缺少有效支出",
      );
    } else check(!wish.transactionId, "願望狀態與交易不一致");
  }
  const months = new Set([
    ...data.transactions.map((e) => e.month),
    ...data.budgets.map((b) => b.month),
    ...data.budgetDefaults.map((b) => b.effectiveMonth),
    monthOf(),
  ]);
  for (const month of months) monthStats(data, month);
  for (const wish of data.wishlist)
    check(Number.isSafeInteger(wish.estimatedAmount), "願望金額過大");
  for (const status of ["wanted", "abandoned"] as const) {
    const total = data.wishlist
      .filter((w) => w.status === status)
      .reduce((sum, w) => sum + w.estimatedAmount, 0);
    check(Number.isSafeInteger(total), "願望金額合計過大");
  }
  return data;
}
export type Outcome = { alert?: string };
export function repository(database: LedgerDB) {
  const pendingWrites = new Set<Promise<unknown>>();
  function track<T>(write: Promise<T>) {
    pendingWrites.add(write);
    const remove = () => {
      pendingWrites.delete(write);
    };
    void write.then(remove, remove);
    return write;
  }
  async function mutate(
    fn: () => Promise<boolean | void>,
    checkAlert = true,
  ): Promise<Outcome> {
    return track(
      database.transaction("rw", database.tables, async () => {
        const month = monthOf();
        const before = checkAlert
          ? monthStats(await database.snapshot(), month).level
          : 0;
        const active = await fn();
        const data = validateData(await database.snapshot());
        if (checkAlert && active) {
          const after = monthStats(data, month).level;
          const recorded =
            data.alertState.find((s) => s.month === month)?.lastLevel ?? before;
          await database.alertState.put({
            month,
            lastLevel: after,
            updatedAt: stamp(),
          });
          if (after > before && after > recorded)
            return {
              alert: `${["", "黃色", "橘色", "紅色", "嚴重", "緊急", "最高"][after]}警戒 · ${data.settings.find((s) => s.key === "alerts")?.value[after - 1].message}`,
            };
        }
        return {};
      }),
    );
  }
  async function ensureMonth(month: string) {
    if (await database.budgets.get(month)) return;
    const amount =
      (
        await database.budgetDefaults
          .where("effectiveMonth")
          .belowOrEqual(month)
          .last()
      )?.amount ?? 20000;
    await database.budgets.add({ month, amount, updatedAt: stamp() });
  }
  async function insert(
    input: EntryInput,
    operationId: string,
    wishlistId?: string,
  ) {
    const existing = await database.transactions
      .where("operationId")
      .equals(operationId)
      .first();
    if (existing) return existing;
    const row = {
      ...entryInput.parse(input),
      id: crypto.randomUUID(),
      operationId,
      month: monthOf(input.date),
      wishlistId,
      createdAt: stamp(),
      updatedAt: stamp(),
    };
    await ensureMonth(row.month);
    await database.transactions.add(row);
    return row;
  }
  return {
    waitForWrites: () => Promise.allSettled([...pendingWrites]),
    openMonth: (month: string) =>
      track(
        database.transaction(
          "rw",
          database.budgetDefaults,
          database.budgets,
          () => ensureMonth(monthSchema.parse(month)),
        ),
      ),
    onboard: (amount: number, alerts: Alerts) =>
      mutate(async () => {
        positive.parse(amount);
        alertSchema.parse(alerts);
        if ((await database.settings.get("onboarding"))?.value) return;
        await database.budgetDefaults.put({
          effectiveMonth: monthOf(),
          amount,
        });
        await database.budgets.put({
          month: monthOf(),
          amount,
          updatedAt: stamp(),
        });
        await database.settings.bulkPut([
          { key: "onboarding", value: true },
          { key: "alerts", value: alerts },
        ]);
        return true;
      }),
    budget: (month: string, amount: number, future: boolean) =>
      mutate(async () => {
        monthSchema.parse(month);
        positive.parse(amount);
        await database.budgets.put({ month, amount, updatedAt: stamp() });
        if (future) {
          await database.budgetDefaults
            .where("effectiveMonth")
            .above(month)
            .delete();
          await database.budgetDefaults.put({ effectiveMonth: month, amount });
          await database.budgets
            .where("month")
            .above(month)
            .modify({ amount, updatedAt: stamp() });
        }
        return month === monthOf() || (future && month < monthOf());
      }),
    alerts: (alerts: Alerts) =>
      mutate(async () => {
        await database.settings.put({
          key: "alerts",
          value: alertSchema.parse(alerts),
        });
        return true;
      }),
    add: (inputs: { input: EntryInput; operationId: string }[]) =>
      mutate(async () => {
        for (const item of inputs) await insert(item.input, item.operationId);
        return inputs.some((i) => monthOf(i.input.date) === monthOf());
      }),
    edit: (id: string, input: EntryInput) =>
      mutate(async () => {
        const old = await database.transactions.get(id);
        check(old && !old.deletedAt, "找不到這筆交易");
        const next = entryInput.parse({ ...input, refundOfId: old.refundOfId });
        check(
          Math.sign(old.amount) === Math.sign(next.amount),
          "請保留原交易的支出或退款類型",
        );
        const month = monthOf(next.date);
        await ensureMonth(month);
        await database.transactions.update(id, {
          ...next,
          month,
          updatedAt: stamp(),
        });
        return old.month === monthOf() || month === monthOf();
      }),
    remove: (id: string, restore = false) =>
      mutate(async () => {
        const row = await database.transactions.get(id);
        check(row, "找不到這筆交易");
        if (Boolean(row.deletedAt) !== restore) return false;
        if (row.wishlistId) {
          const wish = await database.wishlist.get(row.wishlistId);
          check(wish, "找不到關聯願望");
          if (restore)
            check(
              wish.status === "wanted",
              "此願望已有其他購買狀態，請先處理願望",
            );
          await database.wishlist.update(wish.id, {
            status: restore ? "bought" : "wanted",
            transactionId: restore ? id : undefined,
            abandonedAt: undefined,
            updatedAt: stamp(),
          });
        }
        await database.transactions.update(id, {
          deletedAt: restore ? undefined : stamp(),
          updatedAt: stamp(),
        });
        return row.month === monthOf();
      }),
    category: (input: Category) =>
      mutate(async () => {
        await database.categories.put(categorySchema.parse(input));
      }, false),
    merge: (source: string, target: string) =>
      mutate(async () => {
        check(
          source !== fallbackId &&
            source !== target &&
            (await database.categories.get(source)) &&
            (await database.categories.get(target)),
          "請選擇有效的合併分類",
        );
        await database.transactions
          .where("categoryId")
          .equals(source)
          .modify({ categoryId: target, updatedAt: stamp() });
        await database.wishlist
          .toCollection()
          .filter((w) => w.categoryId === source)
          .modify({ categoryId: target, updatedAt: stamp() });
        const previous = await database.settings.get("rules");
        const rules = previous?.key === "rules" ? previous.value : {};
        for (const [key, value] of Object.entries(rules))
          if (value === source) rules[key] = target;
        rules[source] = target;
        await database.settings.put({ key: "rules", value: rules });
        await database.categories.delete(source);
      }, false),
    wish: (input: WishInput, id: string = crypto.randomUUID()) =>
      mutate(async () => {
        const old = await database.wishlist.get(id);
        await database.wishlist.put({
          ...wishInput.parse(input),
          id,
          status: old?.status ?? "wanted",
          transactionId: old?.transactionId,
          abandonedAt: old?.abandonedAt,
          createdAt: old?.createdAt ?? stamp(),
          updatedAt: stamp(),
        });
      }, false),
    wishStatus: (id: string, status: "wanted" | "abandoned") =>
      mutate(async () => {
        const old = await database.wishlist.get(id);
        check(old && old.status !== "bought", "請先到帳本刪除關聯支出");
        if (old.status === status) return;
        await database.wishlist.update(id, {
          status,
          abandonedAt: status === "abandoned" ? today() : undefined,
          updatedAt: stamp(),
        });
      }, false),
    buy: (id: string, input: EntryInput, operationId: string) =>
      mutate(async () => {
        const wish = await database.wishlist.get(id);
        check(wish, "找不到願望");
        if (
          wish.status === "bought" &&
          (await database.transactions.get(wish.transactionId ?? ""))
            ?.operationId === operationId
        )
          return false;
        check(
          wish.status === "wanted" && input.amount > 0 && !input.refundOfId,
          "只有想購買的願望可轉成支出",
        );
        const entry = await insert(input, operationId, id);
        await database.wishlist.update(id, {
          status: "bought",
          transactionId: entry.id,
          abandonedAt: undefined,
          updatedAt: stamp(),
        });
        return entry.month === monthOf();
      }),
    import: (data: Data) =>
      mutate(async () => {
        const parsed = validateData(dataSchema.parse(data));
        for (const table of database.tables) await table.clear();
        await database.settings.bulkPut(parsed.settings);
        await database.budgetDefaults.bulkPut(parsed.budgetDefaults);
        await database.budgets.bulkPut(parsed.budgets);
        await database.categories.bulkPut(parsed.categories);
        await database.transactions.bulkPut(parsed.transactions);
        await database.wishlist.bulkPut(parsed.wishlist);
        await database.alertState.bulkPut(parsed.alertState);
      }, false),
  };
}
export const repo = repository(db);
