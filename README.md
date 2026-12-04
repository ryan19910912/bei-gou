# 貝狗🥯💸

繁體中文個人記帳 PWA。以台北時間計算月份與預算，金額採新台幣整數。帳本、願望和設定保存在裝置的 IndexedDB。首次載入並顯示「離線可用」後，核心功能可在離線時使用。

## 本機執行

使用 Node.js 22 和 npm。

```sh
npm ci
npm run dev
```

測試離線或安裝流程時，請使用正式建置版本。Service Worker 在開發模式停用。

```sh
npm run build
npm run preview
```

## 部署到 Vercel

1. 將本專案原始碼和 `package-lock.json` 推到 GitHub，並在 Vercel 選擇 **Add New → Project** 匯入。
2. `vercel.json` 已指定 Vite、`npm ci`、`npm run build` 和輸出目錄 `dist`。不需要環境變數或 Functions。
3. 按 **Deploy**。部署後，請固定使用同一個 Production HTTPS 網址來記帳。預覽網址與正式網址各自擁有本機資料。

也可在專案根目錄執行以下指令，按 Vercel CLI 提示登入並連結專案。

```sh
npx vercel --prod
```

部署設定可參考 [Vercel 建置文件](https://vercel.com/docs/builds/configure-a-build)。

## 安裝與資料移轉

- iPhone 在 Safari 開啟正式網址，從分享選單加入主畫面。Android 在 Chrome 透過選單安裝應用程式或新增到主畫面。看到「離線可用」後可關閉應用程式，再以飛航模式冷啟動驗收。
- 從設定匯出完整 JSON，並在目標環境的首次使用畫面或設定頁匯入。匯入前可檢查範圍。已有帳本時，必須再次確認完整覆蓋。
- JSON 內含私人消費資料且未加密。請自行妥善保管。CSV 用於閱讀及分析。報告只寫入剪貼簿，分享給外部 AI 由使用者自行決定。
- 資料以裝置、瀏覽器與網站來源為界。部分安裝環境可能另有儲存空間。清除網站資料或更換裝置後，可使用先前匯出的 JSON 重新匯入。

## 驗證方式

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

Windows 可使用已安裝的 Edge 執行端到端測試。

```powershell
$env:PW_CHANNEL = 'msedge'
npm run e2e
```

交付驗證已通過 `npm ci`、Lint、TypeScript 正式建置、12 項單元及資料庫測試，以及 2 項 Edge 端到端測試。瀏覽器測試涵蓋離線冷啟動、快速記帳、退款、願望購買、圖表、JSON 與 CSV 匯出、取消覆蓋、新環境匯入，以及更新 Service Worker 後保留帳本。

手機實機及 Vercel 正式網址需要在目標裝置與部署後驗收。資料庫目前為 Schema v1，後續版本應透過 Dexie migration 升級。正式帳本從空白開始，測試資料僅由測試建立。
"# bei-gou" 
