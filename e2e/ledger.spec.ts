import { expect, test } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

test("首次使用、離線冷啟動、退款、願望、匯出與移轉", async ({
  page,
  context,
  browser,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "開始使用" }).click();
  await expect(page.getByRole("heading", { name: "預算總覽" })).toBeVisible();
  await expect(page.getByText("離線可用")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("mobile-dashboard.png") });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.close();
  const offline = await context.newPage();
  await offline.goto("/#ledger");
  await expect(
    offline.getByRole("heading", { name: "交易帳本" }),
  ).toBeVisible();
  await offline.getByRole("button", { name: "快速記帳" }).click();
  await offline
    .locator("textarea")
    .fill("233 米飛兔吊飾\n花費 1,100，Pazzo衣服");
  await offline.getByRole("button", { name: "解析並預覽" }).click();
  await offline.getByRole("button", { name: "儲存 2 筆" }).click();
  await expect(offline.getByText("Pazzo衣服")).toBeVisible();
  await offline.getByRole("button", { name: "Pazzo衣服操作" }).click();
  await offline.getByRole("button", { name: "退款", exact: true }).click();
  await offline.getByLabel("金額").fill("100");
  await offline.getByRole("button", { name: "儲存交易" }).click();
  await expect(offline.getByText("Pazzo衣服退款")).toBeVisible();
  await offline.getByRole("link", { name: "願望", exact: true }).click();
  await offline.getByRole("button", { name: "新增願望" }).click();
  await offline.getByLabel("商品名稱").fill("帆布包");
  await offline.getByLabel("預計價格").fill("3000");
  await offline.getByRole("button", { name: "儲存願望" }).click();
  await offline.getByRole("button", { name: "試算", exact: true }).click();
  await expect(offline.getByText("預計剩餘")).toBeVisible();
  await offline.getByRole("button", { name: "關閉" }).click();
  await offline.getByRole("button", { name: "確認購買" }).click();
  await offline.getByLabel("金額").fill("2800");
  await offline.getByRole("button", { name: "儲存交易" }).click();
  await expect(
    offline.getByText("已購買", { exact: true }).last(),
  ).toBeVisible();
  await offline.getByRole("link", { name: "分析", exact: true }).click();
  await expect(
    offline.getByRole("heading", { name: "每日累計淨支出" }),
  ).toBeVisible();
  await offline.getByRole("link", { name: "設定", exact: true }).click();
  const downloaded = offline.waitForEvent("download");
  await offline.getByRole("button", { name: "匯出 JSON" }).click();
  const json = await downloaded;
  expect(json.suggestedFilename()).toMatch(/^beigou-/);
  await offline.getByRole("button", { name: "匯出 CSV" }).click();
  const csv = offline.waitForEvent("download");
  await offline.getByRole("button", { name: "下載 CSV" }).click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  await offline.getByLabel("匯入 JSON").setInputFiles((await json.path())!);
  await offline.getByRole("button", { name: "繼續", exact: true }).click();
  await expect(
    offline.getByRole("heading", { name: "最後確認覆蓋" }),
  ).toBeVisible();
  await offline.getByRole("button", { name: "取消", exact: true }).click();
  await expect(
    offline.getByRole("heading", { name: "最後確認覆蓋" }),
  ).toBeHidden();
  const other = await browser.newContext();
  try {
    const fresh = await other.newPage();
    await fresh.goto("/");
    await fresh.getByLabel("匯入 JSON").setInputFiles((await json.path())!);
    await fresh.getByRole("button", { name: "確認匯入" }).click();
    await expect(
      fresh.getByRole("heading", { name: "預算總覽" }),
    ).toBeVisible();
    await expect(fresh.getByText("Pazzo衣服退款")).toBeVisible();
    await fresh.reload();
    await expect(fresh.getByText("Pazzo衣服退款")).toBeVisible();
  } finally {
    await other.close();
  }
});

test("等待下一版 Service Worker 並保留帳本", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "開始使用" }).click();
  await expect(page.getByText("離線可用")).toBeVisible();
  await page.getByRole("button", { name: "新增交易" }).click();
  await page.getByLabel("名稱", { exact: true }).fill("更新前的交易");
  await page.getByLabel("金額").fill("111");
  await page.getByRole("button", { name: "儲存交易" }).click();
  await expect(page.getByText("更新前的交易")).toBeVisible();
  const worker = "dist/sw.js";
  const original = await readFile(worker, "utf8");
  try {
    await writeFile(worker, original + "\n// Test service worker revision\n");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    const reload = page.getByRole("button", { name: "重新載入", exact: true });
    await expect(reload).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await Promise.all([page.waitForEvent("load"), reload.click()]);
    await expect(page.getByText("更新前的交易")).toBeVisible();
  } finally {
    await writeFile(worker, original);
  }
});
