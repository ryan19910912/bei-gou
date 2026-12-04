import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  Utensils,
  Shirt,
  Sparkles,
  Gem,
  TrainFront,
  ShoppingBag,
  Gamepad2,
  HeartPulse,
  Laptop,
  Plane,
  Gift,
  Ellipsis,
  Coffee,
  BookOpen,
  PawPrint,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  X,
  ReceiptText,
  Wallet,
} from "lucide-react";
const Icons = {
  Utensils,
  Shirt,
  Sparkles,
  Gem,
  TrainFront,
  ShoppingBag,
  Gamepad2,
  HeartPulse,
  Laptop,
  Plane,
  Gift,
  Ellipsis,
  Coffee,
  BookOpen,
  PawPrint,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  X,
  ReceiptText,
  Wallet,
};
import {
  fallbackId,
  message,
  money,
  monthLabel,
  monthOf,
  shiftMonth,
  type Category,
  type Entry,
} from "./domain";

export function CategoryIcon({ category }: { category?: Category }) {
  const Icon = Icons[category?.icon ?? "Ellipsis"];
  return (
    <span className="category-icon" style={{ color: category?.color }}>
      <Icon size={18} />
    </span>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function WrapText({
  value,
  onValueChange,
  singleLine = false,
  ...props
}: Omit<ComponentProps<"textarea">, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  singleLine?: boolean;
}) {
  return (
    <span className="wrap-text">
      <span aria-hidden="true" data-value={value + "\u200b"} />
      <textarea
        rows={1}
        {...props}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          onValueChange(singleLine ? next.replace(/\n/g, " ") : next);
        }}
        onKeyDown={(event) => {
          props.onKeyDown?.(event);
          if (singleLine && event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
    </span>
  );
}
export function DateField({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string;
  max: string;
  onChange: (date: string) => void;
}) {
  return (
    <Field label={label}>
      <span className="date-control">
        <span aria-hidden="true">{value || "選擇日期"}</span>
        <CalendarDays aria-hidden="true" size={17} />
        <input
          type="date"
          aria-label={label}
          required
          max={max}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
    </Field>
  );
}
export function CategorySelect({
  categories,
  value,
  onChange,
  optional = false,
}: {
  categories: Category[];
  value?: string;
  onChange: (id: string) => void;
  optional?: boolean;
}) {
  return (
    <select
      value={value ?? (optional ? "" : fallbackId)}
      onChange={(e) => onChange(e.target.value)}
    >
      {optional && <option value="">選擇分類（選填）</option>}
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
export function MonthPicker({
  month,
  setMonth,
}: {
  month: string;
  setMonth: (m: string) => void;
}) {
  return (
    <div className="month-picker">
      <button
        aria-label="上個月"
        onClick={() => setMonth(shiftMonth(month, -1))}
      >
        <Icons.ChevronLeft size={17} />
      </button>
      <label>
        <span>
          <Icons.CalendarDays size={16} />
          {monthLabel(month)}
        </span>
        <input
          aria-label="選擇月份"
          type="month"
          value={month}
          max={monthOf()}
          onChange={(e) => {
            if (
              /^\d{4}-\d{2}$/.test(e.target.value) &&
              e.target.value <= monthOf()
            )
              setMonth(e.target.value);
          }}
        />
      </label>
      <button
        aria-label="下個月"
        disabled={month >= monthOf()}
        onClick={() => setMonth(shiftMonth(month, 1))}
      >
        <Icons.ChevronRight size={17} />
      </button>
    </div>
  );
}
export function Modal({
  title,
  onClose,
  children,
  locked = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
      aria-labelledby="dialog-title"
    >
      <header>
        <h2 id="dialog-title">{title}</h2>
        <button
          className="icon-button"
          disabled={locked}
          onClick={onClose}
          aria-label="關閉"
        >
          <Icons.X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Empty({
  icon: Icon = Icons.ReceiptText,
  title,
  detail,
  children,
}: {
  icon?: typeof Icons.ReceiptText;
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={24} />
      </span>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {children}
    </div>
  );
}
export function EntryRow({
  entry,
  category,
  children,
}: {
  entry: Entry;
  category?: Category;
  children?: ReactNode;
}) {
  return (
    <div className="entry">
      <CategoryIcon category={category} />
      <div className="entry-label">
        <strong>{entry.name}</strong>
        <small>
          {entry.date.slice(5).replace("-", "/")} · {category?.name}
          {entry.amount < 0 ? " · 退款" : ""}
          {entry.deletedAt ? " · 已刪除" : ""}
        </small>
        {entry.note && <small className="note">{entry.note}</small>}
      </div>
      <strong className={entry.amount < 0 ? "green" : ""}>
        {entry.amount < 0 ? "+" : "−"}
        {money(Math.abs(entry.amount))}
      </strong>
      {children}
    </div>
  );
}
export function Metric({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon?: typeof Icons.Wallet;
  tone?: string;
}) {
  return (
    <div className="metric">
      <div>
        {label}
        {Icon && <Icon size={17} />}
      </div>
      <strong className={tone}>{value}</strong>
    </div>
  );
}
export function Amount({ value, tone }: { value: number; tone?: string }) {
  return <span className={tone}>{money(value)}</span>;
}
export function useTask() {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
