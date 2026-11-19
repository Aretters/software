# Research: 簡易小投票器

研究日期：2026-10-19。所有待定技術選擇已解決，無待釐清事項。

## 1. 應用程式與版本策略

- Decision: 採使用者指定 TypeScript、React、Vite，使用 react-ts 範本作為實作起點。
  Node.js 採 22.12 以上的受支援 LTS 版本；npm 管理套件，實作時解析相容穩定版並提交 lockfile。
  不以 --force 或 --legacy-peer-deps 跳過衝突；確切套件版本由實作時的 lockfile 記錄。
- Rationale: Vite 官方列 Node 20.19+ 或 22.12+，Vitest 官方目前要求 Node >=22.12、Vite >=6.4；
  使用兩者共同支援的 Node 版本。小型單頁沒有伺服器或路由需求。
- Alternatives considered: React 全端框架、後端服務、額外路由均增加本次未要求的範圍。
- Sources: https://vite.dev/guide/ 、https://vitest.dev/guide/

## 2. Tailwind CSS 整合

- Decision: 使用 Tailwind CSS 4 與 @tailwindcss/vite 外掛，在 CSS 入口匯入 tailwindcss。
- Rationale: 官方 Vite 整合可直接套用，不需另外建立舊版設定流程。
- Alternatives considered: PostCSS 整合可行，但現有 Vite 無須再增加轉換層；不混用 v3 教學。
- Source: https://tailwindcss.com/docs/installation/using-vite

## 3. 狀態與資料生命週期

- Decision: React useState 管理單一 PollState，純函式驗證與計票，採 functional updater 更新。
  每個 App 掛載時透過工廠建立新狀態；不使用任何持久儲存或網路請求。
- Rationale: 符合使用者選擇 A，狀態更新原子化且易測試；不在 updater、render 或 Effect 中執行副作用。
- Alternatives considered: useReducer 可用但此狀態規模不必增加 action 層；全域 store 與儲存服務無必要。
- Source: https://react.dev/reference/react/useState

## 4. 自動化測試

- Decision: Vitest 執行單元測試與 jsdom 元件測試，搭配 React Testing Library、user-event、jest-dom。
  明確設定 jsdom、測試清理與測試 setup；Vitest 不取代 TypeScript 型別檢查。
- Rationale: 以使用者可見行為驗證單選、送出、錯誤與結果；unknown 邏輯邊界可測非法型態與多選。
- Alternatives considered: happy-dom 較輕但部分瀏覽器行為不完整；完整瀏覽器驗收於 quickstart 手動補足，
  本次不增加第二套端對端自動化框架。
- Sources: https://vitest.dev/guide/environment.html 、https://testing-library.com/docs/react-testing-library/setup/

## 5. 機敏設定

- Decision: 本功能不需環境變數或任何秘密；禁止把秘密放入 VITE_* 或其他前端建置輸入。
  未來若需秘密，必須另行規劃可信伺服器邊界，不能把環境變數直接當作前端保密方式。
- Rationale: Vite 公開環境變數會進入客戶端 bundle，環境變數來源本身不代表內容保密。
- Alternatives considered: 在 .env 保存並公開 API key 仍會外洩，不採用。
- Source: https://vite.dev/guide/env-and-mode

## 6. UI 與失敗處理

- Decision: 使用原生 radio、fieldset、label 與 submit，錯誤 role=alert，結果 aria-live=polite。
  初始隱藏結果；成功後顯示兩項數字。先驗證與計算再提交新狀態。
- Rationale: 不依賴自製互斥控制，維持鍵盤操作及可測試性；符合投票後立即顯示要求。
- Alternatives considered: 以 disabled 按鈕阻止空送出無法展示指定錯誤；計票後回滾增加狀態風險。
