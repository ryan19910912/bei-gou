import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LedgerDB, repository, validateData } from "./db";
import {
  alertDefaults,
  budgetFor,
  daysIn,
  fallbackId,
  levelOf,
  monthOf,
  monthStats,
  parseLine,
  readAmount,
  shiftMonth,
  stamp,
  today,
  type EntryInput,
} from "./domain";
import { csvText, readBackup } from "./transfer";

let db: LedgerDB;
let repo: ReturnType<typeof repository>;
const input = (
  amount: number,
  name = "測試支出",
  date = today(),
): EntryInput => ({ amount, name, date, categoryId: fallbackId, note: "" });
const operation = (entry: EntryInput) => ({
  input: entry,
  operationId: crypto.randomUUID(),
});
beforeEach(async () => {
  db = new LedgerDB("test-" + crypto.randomUUID());
  repo = repository(db);
  await repo.onboard(20000, alertDefaults);
});
afterEach(async () => {
  await db.delete();
});

it.each([false, true])("升級舊帳本時加入水晶分類並保留既有資料（已有分類：%s）", async (hasCategory) => {
  const name = "legacy-" + crypto.randomUUID();
  const legacy = new Dexie(name);
  legacy.version(1).stores({ categories: "id", transactions: "id" });
  const existing = { id: crypto.randomUUID(), name: hasCategory ? "水晶周邊" : "自訂分類" };
  const transaction = { id: crypto.randomUUID(), categoryId: existing.id };
  await legacy.table("categories").add(existing);
  await legacy.table("transactions").add(transaction);
  legacy.close();

  const upgraded = new LedgerDB(name);
  try {
    const categories = await upgraded.categories.toArray();
    expect(categories).toContainEqual(existing);
    expect(categories.filter((category) => category.name === "水晶周邊")).toHaveLength(1);
    expect(await upgraded.transactions.get(transaction.id)).toEqual(transaction);
  } finally {
    await upgraded.delete();
  }
});

it("將其他支出排在內建和自訂分類之後", async () => {
  await db.categories.add({
    id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    name: "自訂分類",
    icon: "Gem",
    color: "#B49BDE",
    createdAt: stamp(),
    updatedAt: stamp(),
  });
  const { categories } = await db.snapshot();
  expect(categories.slice(-3).map(({ name }) => name)).toEqual([
    "水晶周邊",
    "自訂分類",
    "其他支出",
  ]);
});

describe("日期、預算與提醒", () => {
  it("按台北午夜切月，閏年二月有 29 天", () => {
    expect(today(new Date("2024-02-29T15:59:59Z"))).toBe("2024-02-29");
    expect(today(new Date("2024-02-29T16:00:00Z"))).toBe("2024-03-01");
    expect(daysIn("2024-02")).toBe(29);
  });
  it("重現 11 月樣本、每日建議與使用率", async () => {
    await repo.add(
      [4080, 1300, 3600, 1100, 233].map((amount, i) =>
        operation(input(amount, "樣本", i < 3 ? "2024-11-04" : "2024-11-05")),
      ),
    );
    const stats = monthStats(await db.snapshot(), "2024-11", "2024-11-05");
    expect(stats).toMatchObject({ spent: 10313, remaining: 9687, daily: 372 });
    expect(stats.usage).toBeCloseTo(51.565);
  });
  it("嚴格低於門檻才提醒、跳級只回傳最高、回升後重發", async () => {
    expect(levelOf(8000, alertDefaults)).toBe(0);
    expect(levelOf(7999, alertDefaults)).toBe(1);
    await repo.add([operation(input(11000))]);
    const expense = operation(input(8600));
    expect((await repo.add([expense])).alert).toContain("緊急");
    expect((await repo.add([expense])).alert).toBeUndefined();
    expect((await db.alertState.get(monthOf()))?.lastLevel).toBe(5);
    await repo.add([operation(input(-100))]);
    expect((await db.alertState.get(monthOf()))?.lastLevel).toBe(4);
    expect((await repo.add([operation(input(1))])).alert).toContain("緊急");
  });
  it("超支保留負餘額及大於 100% 的使用率", async () => {
    await repo.add([operation(input(21000))]);
    expect(monthStats(await db.snapshot(), monthOf())).toMatchObject({
      remaining: -1000,
      usage: 105,
      daily: 0,
    });
  });
  it("單月覆寫獨立，未來方案更新已建立月份", async () => {
    const current = monthOf(),
      next = shiftMonth(current, 1),
      previous = shiftMonth(current, -1);
    await repo.openMonth(previous);
    await repo.openMonth(next);
    await repo.budget(current, 18000, false);
    expect(budgetFor(await db.snapshot(), next)).toBe(20000);
    await repo.budget(current, 22000, true);
    expect(budgetFor(await db.snapshot(), next)).toBe(22000);
    expect(budgetFor(await db.snapshot(), previous)).toBe(20000);
  });
});
describe("原子帳本", () => {
  it("跨月退款、退款上限、刪除與復原依關聯重新驗證", async () => {
    const old = shiftMonth(monthOf(), -1);
    await repo.add([operation(input(2000, "褲子", old + "-01"))]);
    const original = (await db.transactions.toArray())[0];
    await repo.add([operation({ ...input(-2000), refundOfId: original.id })]);
    expect(monthStats(await db.snapshot(), old).net).toBe(2000);
    expect(monthStats(await db.snapshot(), monthOf()).remaining).toBe(22000);
    await expect(
      repo.add([operation({ ...input(-1), refundOfId: original.id })]),
    ).rejects.toThrow("累計退款");
    await expect(repo.remove(original.id)).rejects.toThrow("有效退款");
    await expect(
      repo.edit(original.id, input(1000, "褲子", old + "-01")),
    ).rejects.toThrow("累計退款");
    const refund = (await db.transactions
      .where("refundOfId")
      .equals(original.id)
      .first())!;
    await repo.remove(refund.id);
    await repo.remove(original.id);
    await expect(repo.remove(refund.id, true)).rejects.toThrow();
    await repo.remove(original.id, true);
    await repo.remove(refund.id, true);
    expect(await db.transactions.count()).toBe(2);
  });
  it("批次錯誤全數回滾，並行連點只儲存一次", async () => {
    const first = operation(input(50)),
      bad = operation(input(0));
    await expect(repo.add([first, bad])).rejects.toThrow();
    expect(await db.transactions.count()).toBe(0);
    await Promise.all([repo.add([first]), repo.add([first])]);
    await repo.add([operation(input(50))]);
    expect(await db.transactions.count()).toBe(2);
  });
  it("願望只扣實付，刪除後再購買禁止復原舊交易", async () => {
    await repo.wish({ name: "包包", estimatedAmount: 3000, note: "" });
    const wish = (await db.wishlist.toArray())[0];
    expect(monthStats(await db.snapshot(), monthOf()).net).toBe(0);
    const id = crypto.randomUUID();
    await Promise.all([
      repo.buy(wish.id, input(2800), id),
      repo.buy(wish.id, input(2800), id),
    ]);
    expect(monthStats(await db.snapshot(), monthOf()).net).toBe(2800);
    const entry = (await db.transactions.toArray())[0];
    await repo.remove(entry.id);
    expect((await db.wishlist.get(wish.id))?.status).toBe("wanted");
    await repo.buy(wish.id, input(2700), crypto.randomUUID());
    await expect(repo.remove(entry.id, true)).rejects.toThrow();
    expect(monthStats(await db.snapshot(), monthOf()).net).toBe(2700);
  });
  it("合併含軟刪除交易、願望與本機規則", async () => {
    const old = (await db.categories.toArray()).find(
      (c) => c.id !== fallbackId,
    )!;
    await repo.add([operation({ ...input(50), categoryId: old.id })]);
    const entry = (await db.transactions.toArray())[0];
    await repo.remove(entry.id);
    await repo.wish({
      name: "餐券",
      estimatedAmount: 50,
      categoryId: old.id,
      note: "",
    });
    await repo.merge(old.id, fallbackId);
    expect((await db.transactions.get(entry.id))?.categoryId).toBe(fallbackId);
    expect((await db.wishlist.toArray())[0].categoryId).toBe(fallbackId);
    expect((await db.settings.get("rules"))?.value).toMatchObject({
      [old.id]: fallbackId,
    });
  });
  it("移轉完整資料，損壞檔回滾且無孤兒引用", async () => {
    await repo.add([operation(input(-200))]);
    const snapshot = await db.snapshot();
    const raw = JSON.stringify({
      format: "beigou",
      schemaVersion: 1,
      exportedAt: stamp(),
      data: snapshot,
    });
    const fresh = new LedgerDB("import-" + crypto.randomUUID());
    try {
      await repository(fresh).import(readBackup(raw));
      expect(await fresh.snapshot()).toEqual(snapshot);
      await expect(
        repository(fresh).import({ ...snapshot, categories: [] }),
      ).rejects.toThrow();
      expect(await fresh.snapshot()).toEqual(snapshot);
      expect(() =>
        readBackup(raw.replace('"schemaVersion":1', '"schemaVersion":2')),
      ).toThrow();
      expect(() =>
        validateData({
          ...snapshot,
          transactions: [...snapshot.transactions, ...snapshot.transactions],
        }),
      ).toThrow();
    } finally {
      await fresh.delete();
    }
  });
});
it("解析快速輸入並保留歧義", () => {
  expect(parseLine("花費　1,100，Pazzo衣服")).toMatchObject({
    amount: "1,100",
    name: "Pazzo衣服",
  });
  expect(parseLine("-2000 褲子退款").amount).toBe("-2000");
  expect(parseLine("2.5 咖啡").error).toBeTruthy();
  expect(parseLine("300 11/4 咖啡").error).toContain("日期");
  expect(() => readAmount("9007199254740992")).toThrow();
  expect(() => readAmount("0")).toThrow();
});
it("CSV 正確處理引號與公式起始字元", () => {
  expect(csvText(" =SUM(1,2)")).toBe('"\' =SUM(1,2)"');
  expect(csvText('一"二')).toBe('"一""二"');
  expect(csvText("\t文字")).toBe('"\'\t文字"');
});
