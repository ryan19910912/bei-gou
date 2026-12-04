import { useState } from "react";
import { Clipboard, Download, Upload } from "lucide-react";
import { z } from "zod";
import {
  dataSchema,
  dateSchema,
  monthOf,
  monthSchema,
  monthStats,
  money,
  percent,
  shiftMonth,
  stamp,
  today,
  totals,
  daysIn,
  type Data,
} from "./domain";
import { db, repo, validateData, type Outcome } from "./db";
import { Field, Modal, useTask } from "./ui";

const envelope = z.object({
  format: z.literal("beigou"),
  schemaVersion: z.literal(1),
  exportedAt: z.iso.datetime(),
  data: dataSchema,
});
export function readBackup(raw: string) {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("無法讀取 JSON，請選擇貝狗匯出的檔案");
  }
  const result = envelope.safeParse(value);
  if (!result.success)
    throw new Error(
      "匯入格式或版本不相容：" + result.error.issues[0].path.join("."),
    );
  return validateData(result.data.data);
}
export const csvText = (value: string) =>
  '"' +
  (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)
    ? "'" + value
    : value
  ).replaceAll('"', '""') +
  '"';
function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function ImportPanel({
  data,
  notify,
}: {
  data: Data;
  notify: (o: Outcome, s?: string) => void;
}) {
  const [pending, setPending] = useState<Data>(),
    [confirm, setConfirm] = useState(false);
  const task = useTask();
  const months = [
    ...new Set([
      ...(pending?.transactions ?? []).map((e) => e.month),
      ...(pending?.budgets ?? []).map((b) => b.month),
    ]),
  ].sort();
  const hasData =
    data.transactions.length > 0 ||
    data.wishlist.length > 0 ||
    data.settings.some((s) => s.key === "onboarding" && s.value);
  return (
    <>
      <label className="button file-button">
        <Upload size={17} />
        匯入 JSON
        <input
          aria-label="匯入 JSON"
          type="file"
          accept="application/json,.json"
          disabled={task.busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              void task.run(async () => {
                if (file.size > 25 * 1024 * 1024)
                  throw new Error("檔案超過 25 MB");
                setPending(readBackup(await file.text()));
                setConfirm(false);
              });
          }}
        />
      </label>
      {task.error && !pending && (
        <p className="error" role="alert">
          {task.error}
        </p>
      )}
      {pending && (
        <Modal
          title={confirm ? "最後確認覆蓋" : "檢查匯入內容"}
          onClose={() => setPending(undefined)}
          locked={task.busy}
        >
          <div className="stack">
            <p>
              {pending.transactions.length} 筆交易（含已刪除）、
              {pending.wishlist.length} 筆願望
            </p>
            <p className="subtle">
              月份範圍{" "}
              {months.length
                ? `${months[0]} 至 ${months.at(-1)}`
                : "無月份資料"}
            </p>
            <p className="warning">
              {hasData
                ? "匯入會完整覆蓋目前的帳本、願望、預算及設定。"
                : "匯入會以檔案內容建立本機帳本與設定。"}
            </p>
            {task.error && (
              <p className="error" role="alert">
                {task.error}
              </p>
            )}
            <div className="row-actions">
              <button
                disabled={task.busy}
                onClick={() => setPending(undefined)}
              >
                取消
              </button>
              <button
                className="primary"
                disabled={task.busy}
                onClick={() => {
                  if (hasData && !confirm) {
                    setConfirm(true);
                    return;
                  }
                  void task.run(async () => {
                    await repo.import(pending);
                    setPending(undefined);
                    notify({}, "資料已匯入");
                  });
                }}
              >
                {confirm ? "確認覆蓋" : hasData ? "繼續" : "確認匯入"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Transfer({
  data,
  month,
  notify,
  compact = false,
}: {
  data: Data;
  month: string;
  notify: (o: Outcome, s?: string) => void;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"csv" | "report">(),
    [range, setRange] = useState("month"),
    [selected, setSelected] = useState(month),
    [start, setStart] = useState(month + "-01"),
    [end, setEnd] = useState(today()),
    [detail, setDetail] = useState(false),
    [report, setReport] = useState("");
  const task = useTask();
  function open(value: "csv" | "report") {
    setMode(value);
    setSelected(month);
    setRange("month");
    setReport("");
    task.setError("");
  }
  async function submit() {
    const m =
      range === "current" || range === "three" || range === "six"
        ? monthOf()
        : monthSchema.parse(selected);
    const from =
      range === "dates"
        ? dateSchema.parse(start)
        : (range === "three"
            ? shiftMonth(m, -2)
            : range === "six"
              ? shiftMonth(m, -5)
              : m) + "-01";
    const to = range === "dates" ? dateSchema.parse(end) : m + "-" + daysIn(m);
    if (from > to) throw new Error("結束日期須在開始日期之後");
    const snapshot = await db.snapshot();
    const entries = snapshot.transactions
      .filter((e) => !e.deletedAt && e.date >= from && e.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date));
    const category = (id: string) =>
      snapshot.categories.find((c) => c.id === id)?.name ?? "其他支出";
    if (mode === "csv") {
      const lines = entries.map((e) =>
        [
          csvText(e.date),
          csvText(e.name),
          csvText(category(e.categoryId)),
          e.amount,
          csvText(e.amount > 0 ? "支出" : "退款"),
          csvText(e.note),
        ].join(","),
      );
      download(
        "\uFEFF日期,名稱,分類,金額,類型,備註\r\n" + lines.join("\r\n"),
        "text/csv;charset=utf-8",
        `beigou-${from}-to-${to}.csv`,
      );
      setMode(undefined);
      notify({}, "CSV 已匯出");
      return;
    }
    const sum = totals(entries);
    const breakdown = snapshot.categories
      .map((c) => ({
        c,
        ...totals(entries.filter((e) => e.categoryId === c.id)),
      }))
      .filter((c) => c.count || c.refunds);
    const months: string[] = [];
    for (
      let cursor = monthOf(from);
      cursor <= monthOf(to);
      cursor = shiftMonth(cursor, 1)
    )
      months.push(cursor);
    const lines = [
      "請依下列資料分析支出變化與可調整項目。僅依提供資料推論，勿捏造金額、交易或原因。",
      `區間：${from} 至 ${to}（台北時間，金額為新台幣）`,
      `區間總支出 ${money(sum.spent)}｜退款 ${money(sum.refunds)}｜淨支出 ${money(sum.net)}｜支出 ${sum.count} 筆`,
      "淨支出＝正數支出減退款，退款按實際交易日統計。預算和剩餘採完整自然月。",
      ...months.map((m) => {
        const s = monthStats(snapshot, m);
        return `${m} 預算 ${money(s.budget)}｜剩餘 ${money(s.remaining)}｜使用率 ${percent(s.usage)}`;
      }),
      "分類（支出／退款／淨額／占正數支出比例）",
      ...breakdown.map(
        (b) =>
          `${b.c.name}：${money(b.spent)}／${money(b.refunds)}／${money(b.net)}／${percent(sum.spent ? (b.spent / sum.spent) * 100 : 0)}`,
      ),
      ...(detail
        ? [
            "交易明細",
            ...entries.map(
              (e) =>
                `${e.date}｜${e.name}｜${category(e.categoryId)}｜${money(e.amount)}${e.note ? `｜${e.note}` : ""}`,
            ),
          ]
        : []),
    ];
    const value = lines.join("\n");
    setReport(value);
    try {
      await navigator.clipboard.writeText(value);
      notify({}, "報告已複製");
    } catch {
      task.setError("無法存取剪貼簿，請選取下方文字手動複製。");
    }
  }
  return (
    <section className="card stack">
      <div>
        <h2>資料匯出與移轉</h2>
        <p className="subtle">
          JSON 含完整私人帳本且未加密，請自行保管。CSV 僅供閱讀與分析。
        </p>
      </div>
      <div className="row-actions">
        {!compact && (
          <>
            <button
              disabled={task.busy}
              onClick={() =>
                void task.run(async () => {
                  download(
                    JSON.stringify(
                      {
                        format: "beigou",
                        schemaVersion: 1,
                        exportedAt: stamp(),
                        data: await db.snapshot(),
                      },
                      null,
                      2,
                    ),
                    "application/json",
                    `beigou-${today()}.json`,
                  );
                  notify({}, "JSON 已匯出");
                })
              }
            >
              <Download size={17} />
              匯出 JSON
            </button>
            <ImportPanel data={data} notify={notify} />
          </>
        )}
        <button onClick={() => open("csv")}>
          <Download size={17} />
          匯出 CSV
        </button>
        <button onClick={() => open("report")}>
          <Clipboard size={17} />
          複製報告與 AI 提示詞
        </button>
      </div>
      {!mode && task.error && (
        <p className="error" role="alert">
          {task.error}
        </p>
      )}
      {mode && (
        <Modal
          title={mode === "csv" ? "匯出 CSV" : "複製報告與 AI 提示詞"}
          onClose={() => setMode(undefined)}
          locked={task.busy}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void task.run(submit);
            }}
          >
            <Field label="資料範圍">
              <select
                value={range}
                onChange={(e) => {
                  setRange(e.target.value);
                  setReport("");
                }}
              >
                <option value="month">指定月份</option>
                {mode === "report" && (
                  <>
                    <option value="current">本月</option>
                    <option value="three">近三個月</option>
                    <option value="six">近半年</option>
                  </>
                )}
                <option value="dates">日期範圍</option>
              </select>
            </Field>
            {range === "month" && (
              <Field label="月份">
                <input
                  type="month"
                  required
                  max={monthOf()}
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                />
              </Field>
            )}
            {range === "dates" && (
              <div className="form-grid">
                <Field label="開始日">
                  <input
                    type="date"
                    required
                    max={today()}
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </Field>
                <Field label="結束日">
                  <input
                    type="date"
                    required
                    max={today()}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </Field>
              </div>
            )}
            {mode === "report" && (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={detail}
                    onChange={(e) => setDetail(e.target.checked)}
                  />
                  包含交易明細
                </label>
                <p className="subtle">
                  報告只會複製到剪貼簿。由你決定是否分享給外部 AI。
                </p>
              </>
            )}
            {task.error && (
              <p className="error" role="alert">
                {task.error}
              </p>
            )}
            {report && (
              <Field label="報告文字">
                <textarea
                  readOnly
                  rows={8}
                  value={report}
                  onFocus={(e) => e.target.select()}
                />
              </Field>
            )}
            <button className="primary" disabled={task.busy}>
              {mode === "csv" ? "下載 CSV" : "複製到剪貼簿"}
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
