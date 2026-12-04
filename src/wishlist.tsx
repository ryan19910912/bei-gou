import { Heart, Link2, Plus } from "lucide-react";
import { useState } from "react";
import {
  fallbackId,
  levels,
  levelOf,
  alertsFor,
  monthOf,
  monthStats,
  money,
  percent,
  readAmount,
  safeInt,
  today,
  type Data,
  type Wish,
} from "./domain";
import { repo, type Outcome } from "./db";
import {
  CategoryIcon,
  CategorySelect,
  Empty,
  Field,
  Metric,
  Modal,
  useTask,
  WrapText,
} from "./ui";
import type { EditorMode } from "./editor";

const labels = { wanted: "想購買", bought: "已購買", abandoned: "已放棄" };
export function Wishlist({
  data,
  edit,
  notify,
}: {
  data: Data;
  edit: (mode: EditorMode) => void;
  notify: (o: Outcome, s?: string) => void;
}) {
  const [filter, setFilter] = useState<Wish["status"] | "all">("all"),
    [editing, setEditing] = useState<Wish | true>(),
    [estimate, setEstimate] = useState<Wish>();
  const task = useTask();
  const wanted = data.wishlist
    .filter((w) => w.status === "wanted")
    .reduce((sum, w) => sum + w.estimatedAmount, 0);
  const rows = data.wishlist
    .filter((w) => filter === "all" || w.status === filter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const stats = monthStats(data, monthOf());
  const remaining = estimate ? stats.remaining - estimate.estimatedAmount : 0;
  const level = levelOf(remaining, alertsFor(data));
  return (
    <div className="stack">
      <div className="wishlist-banner card">
        <div>
          <Heart size={20} />
          <p>想購買總額</p>
          <strong>{money(wanted)}</strong>
          <small>待購買項目不占用預算</small>
        </div>
        <button className="primary" onClick={() => setEditing(true)}>
          <Plus size={17} /> 新增願望
        </button>
      </div>
      <div className="segments">
        <button
          aria-pressed={filter === "all"}
          onClick={() => setFilter("all")}
        >
          全部
        </button>
        {Object.entries(labels).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => setFilter(key as Wish["status"])}
          >
            {label}
          </button>
        ))}
      </div>
      {task.error && (
        <p className="error" role="alert">
          {task.error}
        </p>
      )}
      {rows.length ? (
        <div className="wish-grid">
          {rows.map((w) => (
            <article className="card wish" key={w.id}>
              <div className="section-head">
                <CategoryIcon
                  category={data.categories.find(
                    (c) => c.id === (w.categoryId ?? fallbackId),
                  )}
                />
                <span className="pill">{labels[w.status]}</span>
              </div>
              <h2>{w.name}</h2>
              <strong>{money(w.estimatedAmount)}</strong>
              {w.note && <p>{w.note}</p>}
              {w.url && (
                <a
                  className="text-button"
                  href={w.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Link2 size={16} />
                  商品網址
                </a>
              )}
              <div className="row-actions">
                {w.status === "wanted" && (
                  <>
                    <button onClick={() => setEstimate(w)}>試算</button>
                    <button onClick={() => edit({ kind: "buy", wish: w })}>
                      確認購買
                    </button>
                    <button
                      disabled={task.busy}
                      onClick={() =>
                        void task.run(async () =>
                          notify(
                            await repo.wishStatus(w.id, "abandoned"),
                            "願望已放棄",
                          ),
                        )
                      }
                    >
                      放棄
                    </button>
                  </>
                )}
                {w.status === "abandoned" && (
                  <button
                    disabled={task.busy}
                    onClick={() =>
                      void task.run(async () =>
                        notify(
                          await repo.wishStatus(w.id, "wanted"),
                          "願望已重新列入",
                        ),
                      )
                    }
                  >
                    重新列入
                  </button>
                )}
                <button onClick={() => setEditing(w)}>編輯</button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section className="card">
          <Empty
            icon={Heart}
            title="沒有符合條件的願望"
            detail="把想買的東西先放在這裡，購買前可以試算。"
          />
        </section>
      )}
      {editing && (
        <WishEditor
          key={editing === true ? "new" : editing.id}
          wish={editing === true ? undefined : editing}
          data={data}
          onClose={() => setEditing(undefined)}
          onSaved={(o) => {
            setEditing(undefined);
            notify(o, "願望已儲存");
          }}
        />
      )}
      {estimate && (
        <Modal title="購買前試算" onClose={() => setEstimate(undefined)}>
          <div className="stack">
            <p>
              {estimate.name} · {money(estimate.estimatedAmount)}
            </p>
            {Number.isSafeInteger(remaining) ? (
              <div className="form-grid">
                <Metric label="預計剩餘" value={money(safeInt(remaining))} />
                <Metric
                  label="預計使用率"
                  value={percent(
                    ((stats.net + estimate.estimatedAmount) / stats.budget) *
                      100,
                  )}
                />
                <Metric
                  label="每日建議額度"
                  value={money(
                    Math.max(
                      0,
                      Math.floor(
                        remaining / (stats.days - Number(today().slice(8)) + 1),
                      ),
                    ),
                  )}
                />
                <Metric
                  label="預計警戒"
                  value={
                    remaining < 0 ? "超支" : level ? levels[level - 1] : "正常"
                  }
                />
              </div>
            ) : (
              <p className="error">估算金額超出範圍</p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
function WishEditor({
  wish,
  data,
  onClose,
  onSaved,
}: {
  wish?: Wish;
  data: Data;
  onClose: () => void;
  onSaved: (o: Outcome) => void;
}) {
  const [name, setName] = useState(wish?.name ?? ""),
    [price, setPrice] = useState(wish ? String(wish.estimatedAmount) : ""),
    [category, setCategory] = useState(wish?.categoryId ?? ""),
    [url, setUrl] = useState(wish?.url ?? ""),
    [note, setNote] = useState(wish?.note ?? "");
  const task = useTask();
  return (
    <Modal
      title={wish ? "編輯願望" : "新增願望"}
      onClose={onClose}
      locked={task.busy}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void task.run(async () => {
            onSaved(
              await repo.wish(
                {
                  name,
                  estimatedAmount: readAmount(price),
                  categoryId: category || undefined,
                  url: url.trim() || undefined,
                  note,
                },
                wish?.id,
              ),
            );
          });
        }}
      >
        <Field label="商品名稱">
          <WrapText
            singleLine
            aria-label="商品名稱"
            required
            autoFocus
            maxLength={120}
            value={name}
            onValueChange={setName}
          />
        </Field>
        <Field label="預計價格">
          <input
            required
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </Field>
        <Field label="分類">
          <CategorySelect
            categories={data.categories}
            value={category}
            onChange={setCategory}
            optional
          />
        </Field>
        <Field label="商品網址（選填）">
          <WrapText
            singleLine
            aria-label="商品網址（選填）"
            inputMode="url"
            maxLength={2048}
            value={url}
            onValueChange={setUrl}
          />
        </Field>
        <Field label="備註（選填）">
          <WrapText
            aria-label="備註（選填）"
            maxLength={1000}
            value={note}
            onValueChange={setNote}
          />
        </Field>
        {task.error && (
          <p className="error" role="alert">
            {task.error}
          </p>
        )}
        <button className="primary" disabled={task.busy}>
          儲存願望
        </button>
      </form>
    </Modal>
  );
}
