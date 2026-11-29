# Tasks — 線上部署（Azure）

**Input** [spec.md](spec.md)、[plan.md](plan.md)、`diagrams/online-deployment-*.puml`
**Owner** SpecKit 組 server／部署負責人

## Phase 1: Diagram First

- [X] T001 建立 `diagrams/online-deployment-components.puml`、`online-deployment-classes.puml`、`online-deployment-sequence.puml`，以 PlantUML CLI 輸出同目錄 PNG。
- [X] T002 撰寫 spec.md、plan.md、tasks.md、quickstart.md，標註 FR 與 F 編號。

## Phase 2: Tests First

- [X] T003 在 `tests/integration/cloud-deployment.test.ts` 先寫：設定解析（本機預設、https 雲端、拒絕 http／路徑／錯誤連接埠）、雲端入口 Host／Origin／JSON 檢查、`/healthz`、Secure Cookie、OAuth state 一次性／過期／未知、`returnTo` 防開放導向、回呼導向與權杖寫入、雲端授權路由回傳網址。[FR-001] [FR-003] [FR-004] [FR-005] [FR-009]

## Phase 3: Server（US1、US2）

- [X] T004 `apps/server/src/config/deployment.ts` 實作 `readDeployment`。[FR-001] [FR-009]
- [X] T005 `apps/server/src/http/bootstrap.ts` 新增 `createCloudEntry`；既有 `createEntries` 不變。[FR-001] [FR-003]
- [X] T006 `apps/server/src/auth/session.ts` 新增 `configureCookies`、`clearCookie`，`teacher-auth-routes.ts` 登出改用。[FR-003]
- [X] T007 `apps/server/src/sheets/web-oauth.ts`、`web-oauth-routes.ts` 實作 Web OAuth；`client.ts`、`teacher-clients.ts` 改依 `SheetsAuth`；`import-route.ts` 加入雲端授權分支。[FR-004] [FR-005]
- [X] T008 `apps/server/src/db/writer.ts`、`worker.ts` 加入獨占鎖定選項。[FR-007]
- [X] T009 `apps/server/src/main.ts` 依模式組裝入口、OAuth、靜態頁與優雅關閉。[FR-001] [FR-002]

## Phase 4: Web

- [X] T010 `apps/web/src/main.tsx` 老師入口在同源時可用；`apps/web/src/api/google.ts` 與 `Prepare.tsx`、`Results.tsx` 支援授權導向與返回提示。[FR-001] [FR-004]

## Phase 5: 部署（US3）

- [X] T011 `package.json` 新增 `start`；`scripts/azure/deploy.ps1` 建立／更新資源、設定應用程式設定（機敏值隱藏輸入）、zip 部署。[FR-006] [FR-008]
- [X] T012a 以組員本人 Azure for Students 帳號部署至 `https://ncu-buzzer-tlg6.azurewebsites.net`（Japan East、F1），線上冒煙測試通過；結果記錄於 quickstart。
- [X] T012b 在 Google Cloud 專案 `software-515012` 建立「網頁應用程式」OAuth 用戶端，回呼網址 `https://ncu-buzzer-tlg6.azurewebsites.net/oauth/google/callback`，寫入 App Service 設定；線上授權與兩份範本匯入驗證通過。[SC-002]

## Phase 6: 驗收

- [X] T013 本機執行 `npm.cmd run typecheck`、`npm.cmd run test`、`npm.cmd run build`，並以雲端模式啟動做 HTTP 冒煙測試；結果記錄於 quickstart。[SC-004]
- [X] T014 雲端以 1 老師＋2 組不同裝置走完 F-01～F-15，並重新啟動網站確認資料保留。[SC-001] [SC-003]
- [X] T015 逐一比對程式與三張 online-deployment 圖，差異修正後重新輸出 PNG（修正：CloudDeployment 不含 exclusive 欄位、權杖由回呼路由寫入）。[原則 VI]
