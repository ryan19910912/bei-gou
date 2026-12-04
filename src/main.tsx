import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { useLiveQuery } from "dexie-react-hooks";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  ChartNoAxesCombined,
  Check,
  CloudDownload,
  Heart,
  House,
  Plus,
  ReceiptText,
  Settings as SettingsIcon,
  ShieldCheck,
  WifiOff,
  Zap,
} from "lucide-react";
import { db, repo, type Outcome } from "./db";
import { message, monthOf } from "./domain";
import { Editor, type EditorMode } from "./editor";
import { Home, Ledger } from "./home";
import { Onboard, Settings } from "./settings";
import { Wishlist } from "./wishlist";
import { Modal, MonthPicker } from "./ui";
import "./style.css";

const Analytics = lazy(() => import("./analytics"));
const nav = [
  {
    id: "home",
    label: "首頁",
    title: "預算總覽",
    description: "掌握這個月的消費與可用預算。",
    artwork: "/icons/budget-overview.png",
    icon: House,
  },
  {
    id: "ledger",
    label: "帳本",
    title: "交易帳本",
    description: "管理支出、退款與補登交易。",
    artwork: "/icons/app-512.png",
    icon: ReceiptText,
  },
  {
    id: "wishlist",
    label: "願望",
    title: "願望清單",
    description: "把想買的東西記下來，購買前先試算。",
    artwork: null,
    icon: Heart,
  },
  {
    id: "analytics",
    label: "分析",
    title: "消費分析",
    description: "看見花費分布與每月變化。",
    artwork: "/icons/budget-overview.png",
    icon: ChartNoAxesCombined,
  },
  {
    id: "settings",
    label: "設定",
    title: "設定",
    description: "管理預算、分類與帳本移轉。",
    artwork: "/icons/app-512.png",
    icon: SettingsIcon,
  },
] as const;
const route = () => nav.find((n) => n.id === location.hash.slice(1)) ?? nav[0];

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error?: unknown }
> {
  state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <main className="welcome">
        <div className="card stack">
          <h1>無法讀取貝狗</h1>
          <p role="alert">{message(this.state.error)}</p>
          <button onClick={() => location.reload()}>重新載入</button>
        </div>
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const data = useLiveQuery(() => db.snapshot());
  useEffect(() => {
    const touchPointer = matchMedia("(pointer: coarse)");
    const preventTouchZoom = (event: Event) => {
      if (touchPointer.matches && event.cancelable) event.preventDefault();
    };
    const preventPinch = (event: TouchEvent) => {
      if (event.touches.length > 1) preventTouchZoom(event);
    };
    const preventWheelZoom = (event: WheelEvent) => {
      if (event.ctrlKey) preventTouchZoom(event);
    };
    const nonPassive = { passive: false };
    // Safari can ignore the viewport restriction for pinch gestures.
    document.addEventListener("gesturestart", preventTouchZoom, nonPassive);
    document.addEventListener("gesturechange", preventTouchZoom, nonPassive);
    document.addEventListener("touchstart", preventPinch, nonPassive);
    document.addEventListener("touchmove", preventPinch, nonPassive);
    document.addEventListener("wheel", preventWheelZoom, nonPassive);
    return () => {
      document.removeEventListener("gesturestart", preventTouchZoom);
      document.removeEventListener("gesturechange", preventTouchZoom);
      document.removeEventListener("touchstart", preventPinch);
      document.removeEventListener("touchmove", preventPinch);
      document.removeEventListener("wheel", preventWheelZoom);
    };
  }, []);
  const [page, setPage] = useState(route),
    [month, setMonth] = useState(monthOf),
    [editor, setEditor] = useState<EditorMode>();
  const [toast, setToast] = useState(""),
    [alert, setAlert] = useState(""),
    [storageError, setStorageError] = useState(""),
    [online, setOnline] = useState(navigator.onLine);
  const [dataRevision, setDataRevision] = useState(0);
  const reloadRequested = useRef(false);
  const [swControlled, setSwControlled] = useState(
    Boolean(navigator.serviceWorker?.controller),
  );
  const {
    offlineReady: [ready],
    needRefresh: [update],
    updateServiceWorker,
  } = useRegisterSW({ onNeedReload: () => {} });
  const onboarded = data?.settings.some(
    (s) => s.key === "onboarding" && s.value,
  );
  useEffect(() => {
    const onHash = () => {
      setPage(route());
      window.scrollTo(0, 0);
    };
    const onConnection = () => setOnline(navigator.onLine);
    const onControl = () => {
      if (reloadRequested.current) location.reload();
      setSwControlled(Boolean(navigator.serviceWorker.controller));
    };
    let lastMonth = monthOf();
    const checkMonth = () => {
      const previousNow = lastMonth;
      const next = monthOf();
      if (previousNow !== next) {
        setMonth((previous) => (previous === previousNow ? next : previous));
        lastMonth = next;
      }
    };
    const timer = window.setInterval(checkMonth, 30000);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("online", onConnection);
    window.addEventListener("offline", onConnection);
    navigator.serviceWorker?.addEventListener("controllerchange", onControl);
    window.addEventListener("focus", checkMonth);
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("online", onConnection);
      window.removeEventListener("offline", onConnection);
      window.removeEventListener("focus", checkMonth);
      navigator.serviceWorker?.removeEventListener(
        "controllerchange",
        onControl,
      );
    };
  }, []);
  useEffect(() => {
    if (onboarded)
      void repo.openMonth(month).catch((e) => setStorageError(message(e)));
  }, [month, onboarded]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const notify = (outcome: Outcome, success = "交易已儲存") => {
    setToast(success);
    if (outcome.alert) setAlert(outcome.alert);
    if (success === "資料已匯入") setDataRevision((value) => value + 1);
  };
  async function reloadForUpdate() {
    if (
      document.querySelector("dialog[open]") ||
      editor ||
      !window.confirm("若有尚未儲存的設定，請先取消並儲存。確定重新載入？")
    )
      return;
    const outcomes = await repo.waitForWrites();
    if (outcomes.some((result) => result.status === "rejected")) return;
    reloadRequested.current = true;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.waiting && !registration?.installing) {
      location.reload();
      return;
    }
    await updateServiceWorker(true);
  }
  if (!data)
    return (
      <main className="welcome" aria-busy="true">
        <p>正在讀取本機帳本…</p>
      </main>
    );
  return (
    <>
      {onboarded ? (
        <div className="app-shell">
          <aside className="sidebar">
            <a href="#home" className="brand">
              <img src="/icons/app-192.png" alt="" />
              <div>
                <strong>貝狗</strong>
                <small>個人記帳</small>
              </div>
            </a>
            <nav aria-label="主要導覽">
              {nav.map((n) => (
                <a
                  key={n.id}
                  href={"#" + n.id}
                  aria-current={page.id === n.id ? "page" : undefined}
                >
                  <n.icon size={20} />
                  <span>{n.label}</span>
                </a>
              ))}
            </nav>
            <div className="local-badge">
              <ShieldCheck size={17} />
              <div>
                資料只存在此裝置<small>本機帳本</small>
              </div>
            </div>
          </aside>
          <main className="page">
            <header className="topbar">
              <div className="mobile-brand">
                <img src="/icons/app-192.png" alt="" />
                貝狗
              </div>
              <div className="connection" role="status">
                {online ? <ShieldCheck size={15} /> : <WifiOff size={15} />}{" "}
                {!online
                  ? "離線模式"
                  : ready || swControlled
                    ? "離線可用"
                    : "本機儲存"}
              </div>
            </header>
            <div className={page.artwork ? "page-title illustrated-title" : "page-title"}>
              <div>
                <h1>{page.title}</h1>
                <p>{page.description}</p>
              </div>
              {page.id !== "wishlist" && (
                <MonthPicker month={month} setMonth={setMonth} />
              )}
              {page.artwork && (
                <img
                  className={page.id === "ledger" || page.id === "settings" ? "title-art corgi-art" : "title-art"}
                  src={page.artwork}
                  alt=""
                  width={384}
                  height={384}
                />
              )}
            </div>
            {storageError && (
              <p role="alert" className="error">
                {storageError}
              </p>
            )}
            {update && (
              <div className="update card">
                <CloudDownload size={19} />
                <span>貝狗有新版本。請先完成並儲存所有編輯。</span>
                <button onClick={() => void reloadForUpdate()}>重新載入</button>
              </div>
            )}
            {(page.id === "home" || page.id === "ledger") && (
              <div className="page-actions">
                <button
                  className="primary"
                  onClick={() => setEditor({ kind: "new" })}
                >
                  <Plus size={19} /> 新增交易
                </button>
                <button onClick={() => setEditor({ kind: "quick" })}>
                  <Zap size={17} /> 快速記帳
                </button>
              </div>
            )}
            {page.id === "home" && (
              <Home data={data} month={month} edit={setEditor} />
            )}
            {page.id === "ledger" && (
              <Ledger
                data={data}
                month={month}
                edit={setEditor}
                notify={notify}
              />
            )}
            {page.id === "wishlist" && (
              <Wishlist data={data} edit={setEditor} notify={notify} />
            )}
            {page.id === "analytics" && (
              <Suspense fallback={<p role="status">正在載入分析…</p>}>
                <Analytics data={data} month={month} notify={notify} />
              </Suspense>
            )}
            {page.id === "settings" && (
              <Settings
                key={month + ":" + dataRevision}
                data={data}
                month={month}
                notify={notify}
              />
            )}
          </main>
        </div>
      ) : (
        <Onboard data={data} notify={notify} />
      )}
      {editor && (
        <Editor
          mode={editor}
          data={data}
          onClose={() => setEditor(undefined)}
          onSaved={(outcome) => {
            setEditor(undefined);
            notify(outcome);
          }}
        />
      )}
      {alert && (
        <Modal title="預算提醒" onClose={() => setAlert("")}>
          <div className="stack">
            <p className="warning">{alert}</p>
            <button className="primary" onClick={() => setAlert("")}>
              知道了
            </button>
          </div>
        </Modal>
      )}
      <div className="toast-region" role="status">
        {toast && (
          <div className="toast">
            <Check size={17} />
            {toast}
          </div>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
