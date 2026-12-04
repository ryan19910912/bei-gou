import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";
import {
  daysIn,
  money,
  monthStats,
  percent,
  shiftMonth,
  totals,
  type Data,
} from "./domain";
import { Empty, Metric } from "./ui";
import { Transfer } from "./transfer";
import type { Outcome } from "./db";

const tooltip = {
  contentStyle: {
    background: "#1B1B1E",
    border: "1px solid #343438",
    borderRadius: 10,
  },
  itemStyle: { color: "#F5F5F5" },
  labelStyle: { color: "#F5F5F5" },
};
const axis = { fill: "#929298", fontSize: 12 };
const fmt = (value: unknown) => money(Number(value));
export default function Analytics({
  data,
  month,
  notify,
}: {
  data: Data;
  month: string;
  notify: (o: Outcome, s?: string) => void;
}) {
  const stats = monthStats(data, month),
    prior = monthStats(data, shiftMonth(month, -1));
  const byCategory = data.categories.map((category) => ({
    name: category.name,
    color: category.color,
    ...totals(stats.entries.filter((e) => e.categoryId === category.id)),
    change:
      totals(stats.entries.filter((e) => e.categoryId === category.id)).net -
      totals(prior.entries.filter((e) => e.categoryId === category.id)).net,
  }));
  const used = byCategory
    .filter((c) => c.spent || c.refunds)
    .sort((a, b) => b.net - a.net);
  const positive = byCategory
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const top = [...stats.entries]
    .filter((e) => e.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);
  const growth = [...byCategory].sort((a, b) => b.change - a.change)[0];
  const daily = Array.from(
    { length: stats.current ? stats.elapsed : daysIn(month) },
    (_, i) => ({
      day: i + 1,
      net: totals(stats.entries.filter((e) => Number(e.date.slice(8)) <= i + 1))
        .net,
    }),
  );
  const history = Array.from({ length: 6 }, (_, i) => {
    const m = shiftMonth(month, i - 5);
    return { month: m, ...monthStats(data, m) };
  });
  const abandoned = data.wishlist
    .filter((w) => w.status === "abandoned" && w.abandonedAt?.startsWith(month))
    .reduce((sum, w) => sum + w.estimatedAmount, 0);
  const difference = stats.net - prior.net;
  return (
    <div className="stack">
      <div className="stats-grid">
        <Metric label="總支出" value={money(stats.spent)} />
        <Metric label="退款總額" value={money(stats.refunds)} tone="green" />
        <Metric label="淨支出" value={money(stats.net)} />
        <Metric label="支出筆數" value={stats.count} />
        <Metric
          label="平均每筆支出"
          value={money(stats.count ? stats.spent / stats.count : 0)}
        />
        <Metric label="平均每日淨支出" value={money(stats.net / stats.elapsed)} />
        <Metric
          label="最高單筆支出"
          value={top.length ? money(top[0].amount) : "—"}
        />
        <Metric
          label="較上月淨支出差額"
          value={`${money(difference)} · ${prior.net > 0 ? percent((difference / prior.net) * 100) : "比例不適用"}`}
        />
        <Metric label="放棄購買（預計金額）" value={money(abandoned)} />
      </div>
      <div className="chart-grid">
        <section className="card chart-card">
          <h2>分類占比</h2>
          <p>按正數支出計算</p>
          {positive.length ? (
            <>
              <div className="chart">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={positive}
                      dataKey="spent"
                      nameKey="name"
                      innerRadius={53}
                      outerRadius={78}
                      isAnimationActive={false}
                    >
                      {positive.map((c) => (
                        <Cell key={c.name} fill={c.color} stroke="#1b1b1e" />
                      ))}
                    </Pie>
                    <Tooltip {...tooltip} formatter={fmt} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="legend">
                {positive.map((c) => (
                  <li key={c.name}>
                    <i style={{ background: c.color }} />
                    {c.name}
                    <b>{percent((c.spent / stats.spent) * 100)}</b>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty title="沒有正數支出" />
          )}
        </section>
        <section className="card chart-card">
          <h2>分類淨支出</h2>
          <p>支出扣除退款後的金額</p>
          {used.length ? (
            <>
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart data={used} margin={{ left: 12, right: 4 }}>
                    <CartesianGrid stroke="#303035" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={axis}
                      interval={0}
                      angle={-25}
                      textAnchor="end"
                      height={63}
                    />
                    <YAxis tick={axis} width={56} />
                    <ReferenceLine y={0} stroke="#929298" />
                    <Tooltip {...tooltip} formatter={fmt} />
                    <Bar
                      dataKey="net"
                      name="淨支出"
                      fill="#DCB479"
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="rank">
                {used.map((c) => (
                  <li key={c.name}>
                    <strong>{c.name}</strong>
                    <small>
                      支出 {money(c.spent)} · 退款 {money(c.refunds)} · 淨額{" "}
                      {money(c.net)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty title="沒有交易可分析" />
          )}
        </section>
        <section className="card chart-card">
          <h2>每日累計淨支出</h2>
          <p>依交易日期累計</p>
          {stats.entries.length ? (
            <div className="chart">
              <ResponsiveContainer>
                <LineChart data={daily}>
                  <CartesianGrid stroke="#303035" vertical={false} />
                  <XAxis dataKey="day" tick={axis} />
                  <YAxis tick={axis} width={58} />
                  <Tooltip {...tooltip} formatter={fmt} />
                  <Line
                    dataKey="net"
                    name="累計淨支出"
                    stroke="#DCB479"
                    strokeWidth={2}
                    dot={daily.length === 1}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty title="沒有交易可分析" />
          )}
        </section>
        <section className="card chart-card">
          <h2>近六個月比較</h2>
          <p>截至所選月份的每月淨支出</p>
          {history.some((m) => m.entries.length) ? (
            <>
              <div className="chart">
                <ResponsiveContainer>
                  <BarChart data={history}>
                    <CartesianGrid stroke="#303035" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={axis}
                      tickFormatter={(m) => m.slice(5) + "月"}
                    />
                    <YAxis tick={axis} width={58} />
                    <Tooltip {...tooltip} formatter={fmt} />
                    <Bar
                      name="淨支出"
                      dataKey="net"
                      fill="#7BCEA3"
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="legend">
                {history.map((m) => (
                  <li key={m.month}>
                    {m.month}
                    <b>{money(m.net)}</b>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty title="近六個月沒有交易" />
          )}
        </section>
        <section className="card stack">
          <h2>前 3 大分類</h2>
          <p className="subtle">依淨支出排序</p>
          {used.length ? (
            <ol className="rank">
              {used.slice(0, 3).map((c) => (
                <li key={c.name}>
                  {c.name}
                  <b>{money(c.net)}</b>
                </li>
              ))}
            </ol>
          ) : (
            <p className="subtle">無資料</p>
          )}
          <p className="subtle">
            {growth?.change > 0
              ? `較上月增加最多：${growth.name}（${money(growth.change)}）`
              : "沒有較上月增加的分類"}
          </p>
        </section>
        <section className="card stack">
          <h2>前 3 大交易</h2>
          <p className="subtle">依正數單筆金額排序</p>
          {top.length ? (
            <ol className="rank">
              {top.map((e) => (
                <li key={e.id}>
                  {e.name}
                  <b>{money(e.amount)}</b>
                </li>
              ))}
            </ol>
          ) : (
            <p className="subtle">無資料</p>
          )}
        </section>
      </div>
      <Transfer data={data} month={month} notify={notify} compact />
    </div>
  );
}
