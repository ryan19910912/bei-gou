import { useState } from "react";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import {
  parseLine,
  readAmount,
  suggest,
  today,
  entryInput,
  fallbackId,
  type Data,
  type Entry,
  type Wish,
} from "./domain";
import { repo, type Outcome } from "./db";
import { CategorySelect, Field, Modal, useTask } from "./ui";

export type EditorMode = {
  kind: "new" | "quick" | "refund" | "edit" | "buy";
  entry?: Entry;
  wish?: Wish;
};
type Draft = {
  operationId: string;
  amount: string;
  name: string;
  date: string;
  categoryId: string;
  note: string;
  manualCategory?: boolean;
  error?: string;
  review?: boolean;
};
export function Editor({
  mode,
  data,
  onClose,
  onSaved,
}: {
  mode: EditorMode;
  data: Data;
  onClose: () => void;
  onSaved: (outcome: Outcome) => void;
}) {
  const { kind, entry, wish } = mode;
  const draft = (values: Partial<Draft> = {}): Draft => ({
    operationId: crypto.randomUUID(),
    amount: "",
    name: "",
    date: today(),
    categoryId: fallbackId,
    note: "",
    ...values,
  });
  const [rows, setRows] = useState(() =>
    kind === "quick"
      ? []
      : [
          draft({
            amount:
              kind === "edit"
                ? String(Math.abs(entry!.amount))
                : kind === "buy"
                  ? String(wish!.estimatedAmount)
                  : "",
            name:
              kind === "refund"
                ? `${entry!.name}退款`
                : (entry?.name ?? wish?.name ?? ""),
            date: kind === "edit" ? entry!.date : today(),
            categoryId: entry?.categoryId ?? wish?.categoryId ?? fallbackId,
            note: kind === "edit" ? entry!.note : "",
            manualCategory: Boolean(entry || wish?.categoryId),
          }),
        ],
  );
  const [text, setText] = useState("");
  const [type, setType] = useState(
    (entry?.amount && entry.amount < 0) || kind === "refund"
      ? "refund"
      : "expense",
  );
  const task = useTask();
  const update = (index: number, patch: Partial<Draft>) =>
    setRows((previous) =>
      previous.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  const preview = () => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (!lines.length || lines.length > 100) {
      task.setError("請輸入 1 至 100 筆交易，每行一筆");
      return;
    }
    task.setError("");
    setRows(
      lines.map((line) => {
        const p = parseLine(line);
        return draft({
          ...p,
          review: p.error?.includes("日期"),
          categoryId: suggest(
            p.name,
            data.transactions,
            data.categories,
            data.settings.find((s) => s.key === "rules")?.value,
          ),
        });
      }),
    );
  };
  const submit = async () => {
    const inputs = rows.map((r) => {
      if (r.review) throw new Error("請先確認標記的交易日期");
      const amount = readAmount(r.amount);
      if (kind !== "quick" && amount < 0)
        throw new Error("請填入正整數金額，退款請選擇類型");
      return {
        operationId: r.operationId,
        input: entryInput.parse({
          date: r.date,
          name: r.name,
          amount:
            kind === "quick" ? amount : type === "refund" ? -amount : amount,
          categoryId: r.categoryId,
          note: r.note,
          refundOfId: kind === "refund" ? entry!.id : undefined,
        }),
      };
    });
    const first = inputs[0];
    const result =
      kind === "edit"
        ? await repo.edit(entry!.id, first.input)
        : kind === "buy"
          ? await repo.buy(wish!.id, first.input, first.operationId)
          : await repo.add(inputs);
    onSaved(result);
  };
  const label = {
    new: "新增交易",
    quick: "快速記帳",
    refund: "新增關聯退款",
    edit: "編輯交易",
    buy: "確認購買",
  }[kind];
  return (
    <Modal title={label} onClose={onClose} locked={task.busy}>
      {kind === "quick" && !rows.length ? (
        <div className="stack">
          <Field label="每行一筆，金額放在名稱前">
            <textarea
              autoFocus
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                "233 米飛兔吊飾\n花費 1,100，Pazzo衣服\n-2000 褲子退款"
              }
            />
          </Field>
          <button className="primary" onClick={preview}>
            <ClipboardList size={17} /> 解析並預覽
          </button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(submit);
          }}
        >
          {kind === "new" && (
            <div className="segments" aria-label="交易類型">
              <button
                type="button"
                aria-pressed={type === "expense"}
                onClick={() => setType("expense")}
              >
                支出
              </button>
              <button
                type="button"
                aria-pressed={type === "refund"}
                onClick={() => setType("refund")}
              >
                退款
              </button>
            </div>
          )}
          {kind === "refund" && (
            <p className="subtle">
              原支出 {entry!.name} · {entry!.date}
            </p>
          )}
          {rows.map((r, i) => (
            <fieldset
              className={kind === "quick" ? "draft stack" : "stack"}
              key={r.operationId}
            >
              {kind === "quick" && <legend>交易 {i + 1}</legend>}
              {r.error && <p className="warning">{r.error}</p>}
              <Field label="名稱">
                <input
                  autoFocus={i === 0}
                  required
                  maxLength={120}
                  value={r.name}
                  onChange={(e) =>
                    update(i, {
                      name: e.target.value,
                      ...(!r.manualCategory
                        ? {
                            categoryId: suggest(
                              e.target.value,
                              data.transactions,
                              data.categories,
                              data.settings.find((s) => s.key === "rules")
                                ?.value,
                            ),
                          }
                        : {}),
                    })
                  }
                />
              </Field>
              <div className="form-grid">
                <Field
                  label={
                    kind === "quick" ? "金額（退款用負數）" : "金額"
                  }
                >
                  <input
                    required
                    inputMode={kind === "quick" ? "text" : "numeric"}
                    value={r.amount}
                    onChange={(e) => update(i, { amount: e.target.value })}
                  />
                </Field>
                <Field label="日期">
                  <input
                    required
                    type="date"
                    max={today()}
                    value={r.date}
                    onChange={(e) =>
                      update(i, { date: e.target.value, review: false })
                    }
                  />
                </Field>
              </div>
              {r.review && (
                <button
                  type="button"
                  onClick={() => update(i, { review: false, error: undefined })}
                >
                  確認使用 {r.date}
                </button>
              )}
              <Field label="分類">
                <CategorySelect
                  categories={data.categories}
                  value={r.categoryId}
                  onChange={(categoryId) =>
                    update(i, { categoryId, manualCategory: true })
                  }
                />
              </Field>
              <Field label="備註（選填）">
                <input
                  maxLength={1000}
                  value={r.note}
                  onChange={(e) => update(i, { note: e.target.value })}
                />
              </Field>
              {kind === "quick" && rows.length > 1 && (
                <button
                  type="button"
                  className="quiet"
                  onClick={() =>
                    setRows(rows.filter((v) => v.operationId !== r.operationId))
                  }
                >
                  <Trash2 size={16} />
                  移除此筆
                </button>
              )}
            </fieldset>
          ))}
          {kind === "quick" && (
            <button
              type="button"
              onClick={() => {
                setRows([]);
                task.setError("");
              }}
            >
              返回文字輸入
            </button>
          )}
          <button className="primary" disabled={task.busy}>
            <Plus size={17} />
            {task.busy
              ? "儲存中…"
              : kind === "quick"
                ? `儲存 ${rows.length} 筆`
                : "儲存交易"}
          </button>
        </form>
      )}
      {task.error && (
        <p role="alert" className="error">
          {task.error}
        </p>
      )}
    </Modal>
  );
}
