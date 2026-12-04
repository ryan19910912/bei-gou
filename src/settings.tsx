import { useState } from "react";
import { Database, Plus, Settings2 } from "lucide-react";
import {
  alertDefaults,
  alertsFor,
  budgetFor,
  fallbackId,
  iconNames,
  levels,
  monthLabel,
  money,
  palette,
  readAmount,
  stamp,
  type Alerts,
  type Category,
  type Data,
} from "./domain";
import { repo, type Outcome } from "./db";
import { CategoryIcon, CategorySelect, Field, Modal, useTask } from "./ui";
import { ImportPanel, Transfer } from "./transfer";

type Notify = (o: Outcome, s?: string) => void;
function AlertFields({
  rows,
  setRows,
}: {
  rows: { amount: string; message: string }[];
  setRows: (rows: { amount: string; message: string }[]) => void;
}) {
  return (
    <div className="stack">
      {rows.map((a, i) => (
        <div className="alert-grid" key={i}>
          <Field label={levels[i] + "門檻"}>
            <input
              inputMode="numeric"
              required
              value={a.amount}
              onChange={(e) =>
                setRows(
                  rows.map((r, x) =>
                    x === i ? { ...r, amount: e.target.value } : r,
                  ),
                )
              }
            />
          </Field>
          <Field label={levels[i] + "提醒文案"}>
            <span className="alert-message-field">
              <span aria-hidden="true">{a.message + "\u200b"}</span>
              <textarea
                required
                rows={1}
                maxLength={120}
                value={a.message}
                onChange={(e) =>
                  setRows(
                    rows.map((r, x) =>
                      x === i ? { ...r, message: e.target.value } : r,
                    ),
                  )
                }
              />
            </span>
          </Field>
        </div>
      ))}
    </div>
  );
}
const fields = (alerts: Alerts) =>
  alerts.map((a) => ({ ...a, amount: String(a.amount) }));
const values = (rows: ReturnType<typeof fields>) =>
  rows.map((a) => ({ ...a, amount: readAmount(a.amount) }));
export function Onboard({ data, notify }: { data: Data; notify: Notify }) {
  const [amount, setAmount] = useState("20000"),
    [rows, setRows] = useState(() => fields(alertDefaults));
  const task = useTask();
  return (
    <main className="welcome">
      <div className="card stack">
        <img
          className="welcome-logo"
          src="/icons/app-512.png"
          alt=""
          width={512}
          height={512}
        />
        <h1>歡迎使用貝狗</h1>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              notify(
                await repo.onboard(readAmount(amount), values(rows)),
                "預算已設定",
              );
              void navigator.storage?.persist?.().catch(() => false);
            });
          }}
        >
          <Field label="每月預算">
            <input
              required
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <details>
            <summary>
              <Settings2 size={17} /> 自訂六級警戒線
            </summary>
            <AlertFields rows={rows} setRows={setRows} />
          </details>
          {task.error && (
            <p className="error" role="alert">
              {task.error}
            </p>
          )}
          <button className="primary" disabled={task.busy}>
            開始使用
          </button>
        </form>
        <ImportPanel data={data} notify={notify} />
      </div>
    </main>
  );
}
export function Settings({
  data,
  month,
  notify,
}: {
  data: Data;
  month: string;
  notify: Notify;
}) {
  const [budget, setBudget] = useState(String(budgetFor(data, month))),
    [future, setFuture] = useState(false);
  const [rows, setRows] = useState(() => fields(alertsFor(data))),
    [category, setCategory] = useState<Category | true>(),
    [merge, setMerge] = useState<Category>(),
    [target, setTarget] = useState(fallbackId);
  const budgetTask = useTask(),
    alertTask = useTask(),
    mergeTask = useTask();
  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <h2>每月預算</h2>
          <p className="subtle">
            {monthLabel(month)} · 目前 {money(budgetFor(data, month))}
          </p>
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              future &&
              !window.confirm(
                `將更新 ${monthLabel(month)} 起的預算，包括已建立的後續月份。確定儲存？`,
              )
            )
              return;
            void budgetTask.run(async () =>
              notify(
                await repo.budget(month, readAmount(budget), future),
                "預算已儲存",
              ),
            );
          }}
        >
          <div className="form-grid">
            <Field label="預算">
              <input
                required
                inputMode="numeric"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </Field>
            <Field label="套用範圍">
              <select
                value={future ? "future" : "month"}
                onChange={(e) => setFuture(e.target.value === "future")}
              >
                <option value="month">僅此月</option>
                <option value="future">此月及未來月份</option>
              </select>
            </Field>
          </div>
          {budgetTask.error && (
            <p className="error" role="alert">
              {budgetTask.error}
            </p>
          )}
          <button disabled={budgetTask.busy}>儲存預算</button>
        </form>
      </section>
      <section className="card">
        <div className="section-head">
          <div>
            <h2>支出分類</h2>
            <p>合併時會一併移轉相關交易、願望及分類規則。</p>
          </div>
          <button onClick={() => setCategory(true)}>
            <Plus size={17} />
            新增分類
          </button>
        </div>
        <div className="category-grid">
          {data.categories.map((c) => (
            <div key={c.id} className="category-row">
              <CategoryIcon category={c} />
              <strong>{c.name}</strong>
              <button onClick={() => setCategory(c)}>編輯</button>
              {c.id !== fallbackId && (
                <button
                  onClick={() => {
                    setTarget(fallbackId);
                    mergeTask.setError("");
                    setMerge(c);
                  }}
                >
                  合併
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="card stack">
        <div>
          <h2>六級警戒線</h2>
          <p className="subtle">剩餘預算嚴格低於門檻才會觸發。由高到低填寫。</p>
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void alertTask.run(async () =>
              notify(await repo.alerts(values(rows)), "警戒設定已儲存"),
            );
          }}
        >
          <AlertFields rows={rows} setRows={setRows} />
          {alertTask.error && (
            <p className="error" role="alert">
              {alertTask.error}
            </p>
          )}
          <button disabled={alertTask.busy}>儲存警戒設定</button>
        </form>
      </section>
      <Transfer data={data} month={month} notify={notify} />
      <section className="card storage">
        <Database size={22} />
        <div>
          <h2>本機儲存</h2>
          <p>
            貝狗 v1.0.0 · 帳本存放在目前瀏覽器的
            IndexedDB。不同裝置、瀏覽器、網址或部分安裝環境的資料可能各自獨立。清除網站資料或遺失裝置時，可用先前匯出的
            JSON 移轉資料。
          </p>
        </div>
      </section>
      {category && (
        <CategoryEditor
          category={category === true ? undefined : category}
          onClose={() => setCategory(undefined)}
          onSaved={(o) => {
            setCategory(undefined);
            notify(o, "分類已儲存");
          }}
        />
      )}
      {merge && (
        <Modal
          title={`合併「${merge.name}」`}
          locked={mergeTask.busy}
          onClose={() => setMerge(undefined)}
        >
          <div className="stack">
            <p>來源分類會移除，相關交易、願望及規則會改用目標分類。</p>
            <Field label="目標分類">
              <CategorySelect
                categories={data.categories.filter((c) => c.id !== merge.id)}
                value={target}
                onChange={setTarget}
              />
            </Field>
            {mergeTask.error && (
              <p role="alert" className="error">
                {mergeTask.error}
              </p>
            )}
            <button
              className="primary"
              disabled={mergeTask.busy}
              onClick={() =>
                void mergeTask.run(async () => {
                  notify(await repo.merge(merge.id, target), "分類已合併");
                  setMerge(undefined);
                })
              }
            >
              確認合併
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function CategoryEditor({
  category,
  onClose,
  onSaved,
}: {
  category?: Category;
  onClose: () => void;
  onSaved: (o: Outcome) => void;
}) {
  const [name, setName] = useState(category?.name ?? ""),
    [icon, setIcon] = useState<Category["icon"]>(category?.icon ?? "Ellipsis"),
    [color, setColor] = useState(category?.color ?? palette[0]);
  const task = useTask();
  return (
    <Modal
      title={category ? "編輯分類" : "新增分類"}
      onClose={onClose}
      locked={task.busy}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void task.run(async () => {
            onSaved(
              await repo.category({
                id: category?.id ?? crypto.randomUUID(),
                name,
                icon,
                color,
                createdAt: category?.createdAt ?? stamp(),
                updatedAt: stamp(),
              }),
            );
          });
        }}
      >
        <Field label="分類名稱">
          <input
            autoFocus
            required
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <fieldset>
          <legend>圖示</legend>
          <div className="icon-grid">
            {iconNames.map((i) => (
              <button
                type="button"
                key={i}
                aria-label={i}
                title={i}
                aria-pressed={i === icon}
                onClick={() => setIcon(i)}
              >
                <CategoryIcon
                  category={{
                    id: "",
                    name: "",
                    icon: i,
                    color,
                    createdAt: "",
                    updatedAt: "",
                  }}
                />
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="分類顏色">
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </Field>
        {task.error && (
          <p className="error" role="alert">
            {task.error}
          </p>
        )}
        <button className="primary" disabled={task.busy}>
          儲存分類
        </button>
      </form>
    </Modal>
  );
}
