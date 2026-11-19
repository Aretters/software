# Quickstart Validation: 簡易小投票器

## Prerequisites

- Node.js >=22.12 的受支援 LTS 版本、npm；本次 Node 22.17.1、npm 10.9.2。
- 在儲存庫根目錄執行。無帳號、環境變數、秘密或外部服務需求。
- package-lock.json 已建立並驗證可重裝。Windows PowerShell 建議使用 npm.cmd，
  本機 npm 的 PowerShell 包裝會吞掉 --run、--host 等參數；下列為確實執行過的命令。

## Setup and Commands

```powershell
npm.cmd ci --fetch-retries=0 --fetch-timeout=20000
npm.cmd run test -- --run
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev -- --host=127.0.0.1
```

開發網址 http://127.0.0.1:5173/ 。正式建置預覽：

```powershell
npm.cmd run preview -- --host=127.0.0.1
```

正式預覽網址 http://127.0.0.1:4173/ 。一般使用可直接執行 npm.cmd run dev。

## Automated Validation Results — 2026-10-19

| Command / checkpoint | Result | Exit code |
| --- | --- | --- |
| npm ci --fetch-retries=0 --fetch-timeout=20000（沙箱外） | 123 packages installed、audit 0 vulnerabilities | 0 |
| npm.cmd run test -- --run | 2 test files、53 passed、0 failed、0 skipped | 0 |
| npm.cmd run typecheck | tsc -b --noEmit 通過 | 0 |
| npm.cmd run build | 型別檢查與 Vite 正式建置通過 | 0 |
| npm.cmd run dev -- --host=127.0.0.1 | 伺服器成功啟動，瀏覽器載入成功 | 持續執行的伺服器 |
| npm.cmd run preview -- --host=127.0.0.1 | 正式預覽成功啟動，瀏覽器載入成功 | 持續執行的伺服器 |

測試覆蓋：src/poll.test.ts 44 個案例，src/App.test.tsx 9 個案例。

- 正常：便當與麵單獨加票、2:1 序列、單選切換、成功後保留選項、重複送出不遺失票數。
- 邊界：初始無預選與隱藏結果、第一票時另一項為 0、缺漏／空白／未知值／錯誤型態／
  空陣列／單項與多項陣列拒絕，0:0 與 2:1 狀態均維持原票數。
- 恢復：錯誤後合法送出只加一票且清除錯誤；UI 有票狀態以隔離 mock 驗證三種錯誤輸出。
- 數值：最後一次安全加票成功，達 Number.MAX_SAFE_INTEGER 後拒絕再加一，原 counts 不變。
- 生命週期：卸載再掛載歸零，兩個 App 實例互不影響。

測試先行紀錄：驗證階段先 7 failed / 9 passed，再完成為 16 passed；
US1 先 8 failed / 16 passed，再完成為 24 passed；
US2 先 5 failed / 48 passed，再完成為 53 passed。
US1 曾抓到測試 ByRoleOptions 不支援 exact 的型別錯誤，修正測試選項後型別檢查通過。
這些預期的中間失敗皆已修正，最後沒有失敗或跳過案例。

## Browser Acceptance Results

本機 in-app Chromium，實際 viewport 1280×720；同時驗證開發版及正式 build preview。

| Scenario | Observed result |
| --- | --- |
| 開啟頁面 | 問題與兩項正確，無預選，結果隱藏 |
| 未選送出 | 顯示「請先選擇一個午餐選項再投票。」；不產生票數 |
| 錯誤後投便當 | 清除錯誤，便當 1、麵 0；結果立即可見 |
| 便當→麵→便當 | 便當 2、麵 1，保留便當選取 |
| 重新整理 | 無預選、結果隱藏；下一次投麵得到 0:1，證明票數歸零 |
| 同來源第二頁面 | 第二頁從零投麵得 0:1，第一頁仍為 2:1；第二頁重載再歸零 |
| 鍵盤 | 方向鍵、Space、Tab、Enter 可選擇並投票 |
| 結果更新時間 | 第一次開發版投票，點擊操作往返約 275ms；含可見性檢查的整個工具呼叫約 696ms，低於 1 秒；這是本次展示環境的觀察上界，不是所有裝置的效能保證 |
| 正式版 console | warn/error 記錄為空 |

成果截圖：[preview.jpg](preview.jpg)。

初次驗收曾遇到既有分頁 viewport 覆寫未生效；T025 已改為先設定尺寸再建立新分頁，完成下列窄螢幕驗收。
沒有新增第二套端對端框架；Vitest/jsdom 不用來取代真實瀏覽器測試。

## Security Review

在正式建置完成後複查輸出，修正原任務 T021 先於首次 build 的順序問題。

實際指令：

```powershell
rg -n 'console\.|import\.meta\.env|process\.env|localStorage|sessionStorage|fetch\(|XMLHttpRequest|https?://' src index.html vite.config.ts
rg -l -e '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{32,}' src dist index.html vite.config.ts package.json
git check-ignore --no-index .env .env.local .env.production node_modules/example dist/index.html
```

兩次 rg 均無符合（rg exit 1 表示無匹配），git check-ignore 成功列出五個忽略目標。
人工審閱確認沒有機敏設定或輸入日誌，沒有應用層網路／持久儲存。
第三方 React bundle 含框架內建錯誤處理程式，不等於應用記錄使用者資料。
秘密樣式掃描僅為補充，不能證明任意字串絕對不含秘密；本專案從未需要或引入真實秘密。

## Completion and Traceability

FR-001–FR-010 與 SC-001–SC-005 對應 tasks.md，正常與邊界測試皆通過。
規格 FR-005 已補齊每項票數上限，與既有資料模型、T015/T017 及固定失敗訊息一致。
桌面與 T025 窄螢幕驗收均已完成；本次無需修改應用程式。
機敏資料原則與測試回報門檻均已檢查。詳細規則參閱
[UI contract](contracts/ui-contract.md) 與 [data model](data-model.md)。

環境紀錄：沙箱 npm 安裝曾因 ENOTFOUND 失敗，npm ci 曾因 npm Exit handler 錯誤失敗；
經核准於沙箱外安裝／重裝成功。沙箱伺服器無法由瀏覽器連線，經核准改於本機回環位址啟動後完成驗收。

## T025 Narrow-screen Acceptance — 2026-10-19

正式建置頁面 http://127.0.0.1:4173/ ，使用真實 Chromium 分頁。
先執行 viewport.set({width:390,height:844})，再建立新分頁；DOM 實測
innerWidth=390、innerHeight=844，確認不是桌面尺寸或 jsdom 模擬。

| Case | Actual result |
| --- | --- |
| 問題、兩個選項與按鈕 | 單欄配置、文字完整、可閱讀操作 |
| 未選擇送出 | 指定錯誤訊息完整呈現，兩項未選取，不計票 |
| 選便當送出 | 錯誤移除，便當 1 票、麵 0 票均可讀 |
| 改選麵送出 | 單選切換成功，便當 1 票、麵 1 票 |
| 水平溢出 | documentElement.clientWidth=375、scrollWidth=375（390 含捲軸），沒有水平溢出 |
| 結果文字截斷 | 每項 clientWidth=278、scrollWidth=278，無文字溢出 |
| console | warn/error 為空 |

截圖：[手機錯誤畫面](mobile-error.jpg)、[手機投票結果](mobile-results.jpg)。
頁面垂直捲動可閱讀完整結果，兩個截圖皆保存完整頁面。完成後已重設 viewport 並關閉驗收分頁。

本次只完成瀏覽器驗收並更新文件，未更動 src/App.tsx 或 src/index.css，
因此未重跑 Vitest／型別／建置；前次結果仍為 53 passed、0 failed、0 skipped。
文件驗證使用 PowerShell Get-Content、Test-Path 與正規表示式，檢查 T025 標記、兩張截圖存在、
實測尺寸紀錄及移除過期未完成狀態，共 4 項通過、0 項失敗。

