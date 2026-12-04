import {
  ArrowDownLeft,
  Clock3,
  Ellipsis,
  Plus,
  ReceiptText,
  ShieldAlert,
  Wallet,
  Zap,
} from "lucide-react";
import { useState } from "react";
import {
  alertsFor,
  levels,
  money,
  monthStats,
  percent,
  type Data,
  type Entry,
} from "./domain";
import { repo, type Outcome } from "./db";
import { Empty, EntryRow, Metric, useTask, WrapText } from "./ui";
import type { EditorMode } from "./editor";

export function Home({
  data,
  month,
  edit,
}: {
  data: Data;
  month: string;
  edit: (mode: EditorMode) => void;
}) {
  const stats = monthStats(data, month);
  const entries = [...stats.entries].sort(sortEntries).slice(0, 5);
  return (
    <div className="dashboard">
      <section className="balance card">
        <div className="balance-content">
          <div className="balance-label">
            <Wallet size={17} /> 剩餘預算
          </div>
          <div className={`balance-number ${stats.remaining < 0 ? "red" : ""}`}>
            {money(stats.remaining)}
          </div>
          <div className="balance-meta">
            <span>
              每月預算 <strong>{money(stats.budget)}</strong>
            </span>
            <span>
              使用率 <strong>{percent(stats.usage)}</strong>
            </span>
          </div>
          <progress
            value={Math.max(0, Math.min(100, stats.usage))}
            max={100}
            aria-label="預算使用率"
          />
          <div className="balance-foot">
            <span>淨支出 {money(stats.net)}</span>
            <span>
              {stats.remaining < 0
                ? "已超支"
                : stats.usage > 100
                  ? "超過預算"
                  : "本月預算進度"}
            </span>
          </div>
        </div>
      </section>
      <div className="dashboard-side">
        {stats.daily !== null && (
          <Metric label="每日建議額度" value={money(stats.daily)} icon={Clock3} />
        )}
        <section
          className={`status card ${stats.remaining < 0 ? "red" : stats.current && stats.level ? "warning" : "green"}`}
        >
          <span>
            <ShieldAlert size={18} />
            {stats.remaining < 0
              ? "已超支"
              : !stats.current
                ? "歷史月份"
                : stats.level
                  ? `${levels[stats.level - 1]}警戒`
                  : "預算正常"}
          </span>
          <p>
            {stats.current && stats.level
              ? alertsFor(data)[stats.level - 1].message
              : stats.current
                ? "目前仍在預算範圍內。"
                : "查看本月的實際預算與支出。"}
          </p>
        </section>
      </div>
      {stats.current && stats.count > 0 && (
        <section className="pace card">
          <Zap size={18} />
          <div>
            <strong>{stats.fast ? "消費速度偏快" : "消費速度穩定"}</strong>
            <p>
              月底線性估算 {money(stats.estimate)}
              {stats.estimate > stats.budget ? "，可能超過預算" : ""}
              。實際金額依之後的支出而定。
            </p>
          </div>
        </section>
      )}
      <section className="card recent">
        <div className="section-head">
          <div>
            <h2>最近交易</h2>
            <p>查看這個月最近的支出與退款</p>
          </div>
          <a className="text-button" href="#ledger">
            查看帳本
          </a>
        </div>
        {entries.length ? (
          entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              category={data.categories.find((c) => c.id === entry.categoryId)}
            />
          ))
        ) : (
          <Empty
            title="這個月還沒有交易"
            detail="記下第一筆支出，就能開始掌握預算。"
          >
            <button onClick={() => edit({ kind: "new" })}>
              <Plus size={16} />
              新增第一筆
            </button>
          </Empty>
        )}
      </section>
    </div>
  );
}
const sortEntries = (a: Entry, b: Entry) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
export function Ledger({
  data,
  month,
  edit,
  notify,
}: {
  data: Data;
  month: string;
  edit: (mode: EditorMode) => void;
  notify: (outcome: Outcome, success?: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [scope, setScope] = useState("active"),
    [selected, setSelected] = useState<string>();
  const task = useTask();
  const rows = data.transactions
    .filter(
      (e) =>
        e.month === month &&
        Boolean(e.deletedAt) === (scope === "deleted") &&
        (!category || e.categoryId === category) &&
        e.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort(sortEntries);
  return (
    <section className="card">
      <div className="filters">
        <WrapText
          singleLine
          aria-label="搜尋交易名稱"
          placeholder="搜尋交易名稱"
          value={query}
          onValueChange={setQuery}
        />
        <select
          aria-label="分類篩選"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">全部分類</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="交易狀態"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="active">有效交易</option>
          <option value="deleted">已刪除</option>
        </select>
      </div>
      {task.error && (
        <p role="alert" className="error">
          {task.error}
        </p>
      )}
      {rows.length ? (
        rows.map((entry) => (
          <div key={entry.id}>
            <EntryRow
              entry={entry}
              category={data.categories.find((c) => c.id === entry.categoryId)}
            >
              <button
                className="icon-button"
                aria-label={`${entry.name}操作`}
                aria-expanded={selected === entry.id}
                onClick={() =>
                  setSelected(selected === entry.id ? undefined : entry.id)
                }
              >
                <Ellipsis size={20} />
              </button>
            </EntryRow>
            {selected === entry.id && (
              <div className="row-actions">
                {entry.deletedAt ? (
                  <button
                    disabled={task.busy}
                    onClick={() =>
                      void task.run(async () => {
                        notify(await repo.remove(entry.id, true), "交易已復原");
                        setSelected(undefined);
                      })
                    }
                  >
                    復原
                  </button>
                ) : (
                  <>
                    <button onClick={() => edit({ kind: "edit", entry })}>
                      編輯
                    </button>
                    {entry.amount > 0 && (
                      <button onClick={() => edit({ kind: "refund", entry })}>
                        <ArrowDownLeft size={16} />
                        退款
                      </button>
                    )}
                    <button
                      className="red"
                      disabled={task.busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `刪除「${entry.name}」？稍後可從已刪除清單復原。`,
                          )
                        )
                          void task.run(async () => {
                            notify(await repo.remove(entry.id), "交易已刪除");
                            setSelected(undefined);
                          });
                      }}
                    >
                      刪除
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))
      ) : (
        <Empty
          icon={ReceiptText}
          title="沒有符合條件的交易"
          detail={
            scope === "deleted"
              ? "刪除的交易會出現在這裡。"
              : "可調整篩選條件，或新增一筆交易。"
          }
        />
      )}
    </section>
  );
}
