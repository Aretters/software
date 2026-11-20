# Implementation Plan — 線上部署（Azure）

**Branch** `004-online-deployment` | **Date** 2026-11-19 | **Spec** [spec.md](spec.md)

## Summary

新增「雲端模式」：以 `PUBLIC_ORIGIN` 啟用，單一 Fastify 入口同時服務老師與學生，改用 Google Web OAuth，Cookie 加 `Secure`，SQLite 改用獨占鎖定並存放在 App Service 永久儲存。附 Azure CLI 部署腳本。未設定時完全維持本機模式。

## 藍圖（Diagram First）

本計畫以下列圖表為主要藍圖，實作後須逐一核對：

| 圖 | 檔案 | 對應程式 |
| --- | --- | --- |
| 組件圖 | [online-deployment-components.puml](../../diagrams/online-deployment-components.puml) | `config/deployment.ts`、`http/bootstrap.ts#createCloudEntry`、`sheets/web-oauth.ts`、`main.ts` |
| 類別圖 | [online-deployment-classes.puml](../../diagrams/online-deployment-classes.puml) | `DeploymentConfig`、`WebOAuthFlow`、`WebTokenHolder`、`SheetsAuth`、`TeacherSheetsClients<A>` |
| 時序圖 | [online-deployment-sequence.puml](../../diagrams/online-deployment-sequence.puml) | 啟動、`/healthz`、`/teacher/google/authorize`、`/oauth/google/callback` |

## Technical Context

- **Language/Runtime** TypeScript on Node.js 24（型別剝除直接執行，與既有專案相同）
- **Framework** Fastify 5、React 19＋Vite 6、better-sqlite3、Vitest
- **Hosting** Azure App Service for Linux，runtime `NODE:24-lts`，Oryx 於部署時 `npm install`＋`npm run build`，啟動 `npm start`
- **Storage** `/home/data/classroom.sqlite`（App Service 永久儲存，Azure Files 掛載）
- **Constraints** 單一執行個體；HTTPS 由 Azure 前端終止，透過 `X-Forwarded-For` 取得用戶端 IP（`trustProxy`）

## Constitution Check

| 原則 | 結果 |
| --- | --- |
| I 核心功能一致 | 不改 F-01～F-15 規則；路由、FIFO、判定共用。通知 OpenSpec 組部署方式。 |
| II 角色權限與階段 | 角色仍由伺服器會話判定；老師／學生 Cookie 以 Path 分離。老師端公開於網路時仍需帳密登入。 |
| III 伺服器判定 | 未變更。 |
| IV Guided Notes 往返 | 只換授權取得方式，讀寫與定位程式不變。 |
| V 可重現驗收 | quickstart 記錄雲端驗收步驟與結果。 |
| VI 圖表優先 | 三張圖已先建立並轉 PNG。 |
| 機敏資料 | 只用 App Service 應用程式設定；腳本以 `-MaskInput` 讀取；`.gitignore` 已排除 `.env*`、`credentials/`。 |
| 交付與驗收 | 憲章寫明「不以部署可公開連線的伺服器作為完成條件」——本功能為加值，不作為核心完成條件。 |

## Design

1. **設定解析** `apps/server/src/config/deployment.ts` 的 `readDeployment(env)`：
   - 無 `PUBLIC_ORIGIN` → `local`，沿用 `TEACHER_PORT`、`STUDENT_PORT`、`STUDENT_HOST` 原驗證。
   - 有 → 必須是 `https://host[:port]`，不可有路徑／查詢；`PORT`（Azure 提供）預設 8080。
2. **雲端入口** `createCloudEntry({ origin, port })`：單一 Fastify，`trustProxy: true`，同樣的 body 限制與逾時；Host＝`origin.host`、Origin＝`origin.origin`、JSON 檢查；`/healthz` 例外。回傳 `{ teacher, student }` 指向同一個 instance，讓既有 `register*Routes(apps, …)` 不需修改。
3. **靜態頁面** `main.ts` 對「不重複的 instance」各註冊一次 `/`、`/teacher`、`/student`、`/assets/:file`；雲端的 `data-teacher-url`、`data-student-url` 為 `PUBLIC_ORIGIN/teacher`、`/student`。
4. **Cookie** `auth/session.ts` 新增 `configureCookies({ secure })` 與 `clearCookie(role)`；雲端模式 `secure=true`。
5. **Web OAuth** `sheets/web-oauth.ts`：`WebOAuthFlow.begin()` 產生 state＋PKCE，`complete()` 驗證一次性 state 並交換權杖；`WebTokenHolder` 實作 `SheetsAuth`。`sheets/web-oauth-routes.ts` 掛載 `GET /oauth/google/callback`。`import-route.ts` 的授權路由在雲端模式回 `{ authorized:false, authorizeUrl }`。
6. **型別放寬** `GoogleSheets`、`TeacherSheetsClients` 改依賴 `SheetsAuth` 介面（`DesktopSheetsOAuth` 結構上已符合）。
7. **資料庫** `ClassroomDatabase(path, { exclusive })`：worker 在 WAL 前設定 `locking_mode=EXCLUSIVE`。
8. **前端** `main.tsx` 老師入口可用條件加入「老師網址與目前頁面同源」；`api/google.ts` 的 `authorizeGoogle()` 遇到 `authorizeUrl` 就導向；回來時讀取 `?google=ok|error` 顯示提示並清除參數。
9. **部署** `package.json` 新增 `start`；`scripts/azure/deploy.ps1`；文件在 [quickstart.md](quickstart.md)。

## Project Structure（新增／修改）

```text
apps/server/src/config/deployment.ts        新增
apps/server/src/http/bootstrap.ts           新增 createCloudEntry
apps/server/src/auth/session.ts             Secure cookie、clearCookie
apps/server/src/http/teacher-auth-routes.ts 登出改用 clearCookie
apps/server/src/sheets/web-oauth.ts         新增
apps/server/src/sheets/web-oauth-routes.ts  新增
apps/server/src/sheets/import-route.ts      雲端授權分支
apps/server/src/sheets/client.ts            SheetsAuth 介面
apps/server/src/sheets/teacher-clients.ts   泛型 SheetsAuth
apps/server/src/db/writer.ts, worker.ts     exclusive 選項
apps/server/src/main.ts                     依模式組裝
apps/web/src/main.tsx                       老師入口可用條件
apps/web/src/api/google.ts                  新增
apps/web/src/teacher/Prepare.tsx, Results.tsx 改用 authorizeGoogle
scripts/azure/deploy.ps1                    新增
tests/integration/cloud-deployment.test.ts  新增
```

## Risks

- **F1 免費方案** CPU 配額低，40 端輪詢可能耗盡；正式展示用 B1。
- **SQLite on Azure Files** 效能低於本機磁碟；以獨占鎖定＋單一寫入者降低風險，課堂規模足夠。
- **Google 未驗證應用程式** 同意畫面為「測試」狀態時，只有加入「測試使用者」的帳號可授權。
