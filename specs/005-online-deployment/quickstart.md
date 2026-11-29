# Quickstart — 部署到 Azure App Service

所有指令在專案根目錄的 PowerShell 執行。Azure、Google 帳號一律由組員本人登入與同意，機敏值不得寫進 repo。

## 0. 先決條件

```powershell
winget install -e --id OpenJS.NodeJS.LTS      # Node.js 24（本機測試用）
winget install -e --id Microsoft.AzureCLI
az login                                       # 用本人 Azure 帳號（學生可用 Azure for Students）
```

本機先確認測試通過：

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run test
```

## 1. 建立 Google OAuth「網頁應用程式」用戶端

雲端版**不能**沿用本機的「電腦版應用程式」JSON。

1. Google Cloud Console → API 和服務 → 憑證 → 建立憑證 → OAuth 用戶端 ID → 類型選「**網頁應用程式**」。
2. 已授權的重新導向 URI 加入：`https://<AppName>.azurewebsites.net/oauth/google/callback`
   - 006 Google 歷史登入另需加入：`https://<AppName>.azurewebsites.net/oauth/identity/callback`（同一網頁用戶端即可；也可另建用戶端並設定 `GOOGLE_IDENTITY_CLIENT_ID`／`GOOGLE_IDENTITY_CLIENT_SECRET`）。
3. 確認已啟用 Google Sheets API；同意畫面若為「測試」狀態，把會授權的 Google 帳號加入「測試使用者」。
4. 記下 Client ID 與 Client Secret（不要存進專案資料夾）。

## 2. 部署

`<AppName>` 必須是全 Azure 唯一的小寫名稱，例如 `ncu-buzzer-g07`。

```powershell
./scripts/azure/deploy.ps1 -AppName <AppName> -ResourceGroup buzzer-rg -Location japaneast -Sku F1 `
  -SpreadsheetIds "<試算表ID1>,<試算表ID2>" -ConfigureGoogle
```

- 第一次會建立資源群組、App Service 方案（Linux）、Node 24 網站，設定應用程式設定並上傳程式。
- `-ConfigureGoogle` 會以隱藏輸入詢問 Client ID／Secret，直接存進 App Service 應用程式設定。
- Azure for Students 訂閱有「允許的部署區域」原則，本組訂閱只允許 `koreacentral`、`indonesiacentral`、`japaneast`、`uaenorth`、`malaysiawest`（可用 `az policy assignment list` 查詢）；離台灣最近的是 `japaneast`。
- 個人 Gmail 帳號登入時若顯示 `No subscriptions found`，請指定目錄：`az login --tenant <你的目錄>.onmicrosoft.com`。
- 本組採 `F1`（免費、不扣額度）：每日 60 CPU 分鐘、無 Always On，閒置後第一次開啟會較慢；若課堂人數多導致配額用完，可改 `B1`（由學生額度支付）。

之後只更新程式：

```powershell
git pull
./scripts/azure/deploy.ps1 -AppName <AppName> -ResourceGroup buzzer-rg -SkipInfra
```

## 3. 應用程式設定一覽

| 名稱 | 值 | 機敏 |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | `https://<AppName>.azurewebsites.net`（設定後即為雲端模式） | 否 |
| `PORT` | 由 Azure 自動提供 | 否 |
| `DATABASE_PATH` | `/home/data/classroom.sqlite`（永久儲存） | 否 |
| `SHEETS_ALLOWED_SPREADSHEET_IDS` | 核准的試算表 ID，逗號分隔 | 否 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | 選用（2026-11-26 起建議）：Google 服務帳戶金鑰 JSON（或其 base64）。設定後匯入與寫回改用服務帳戶，老師不需授權；需在同專案啟用 Sheets API 與 Drive API，學習單副本設為「知道連結的任何人：編輯者」，課程活動也可只分享給服務帳戶並在「課程設定」分頁 A1 填課程代碼 | **是** |
| `GOOGLE_OAUTH_CLIENT_ID` | 網頁應用程式用戶端 ID（未設定服務帳戶時用於老師授權試算表；亦供 Google 歷史登入） | 否 |
| `GOOGLE_OAUTH_CLIENT_SECRET` | 用戶端密鑰 | **是** |
| `TEACHER_USERNAME`／`TEACHER_PASSWORD_HASH` | 選用：環境預設老師（雜湊，非明碼） | **是** |
| `OPERATION_INTENT_KEY` | 006 組密碼操作簽章，至少 32 bytes 隨機值；`deploy.ps1` 首次部署自動產生，之後保留原值 | **是** |
| `GOOGLE_IDENTITY_CLIENT_ID`／`GOOGLE_IDENTITY_CLIENT_SECRET` | 選用：006 Google 歷史登入專用用戶端；未設定時沿用 `GOOGLE_OAUTH_*` | Secret **是** |

## 4. 雲端驗收（SC-001～SC-004）

1. 開 `https://<AppName>.azurewebsites.net/healthz` → `{"ok":true}`。
2. 老師電腦開 `/teacher`：註冊 → 登入 → 建立活動 → 授權 Google → 匯入單題版與題組版，核對 12 個格位。
3. 兩支不同裝置（手機 4G 與另一台電腦）開 `/student`，以活動代碼加入兩個組別。
4. 開始 → 兩組送答（含同題競速、重送）→ 確認學生端看不到他組 → 結束 → 雙方結果一致 → 寫回測試副本並還原。
5. Azure 入口網站「重新啟動」網站 → 老師重新登入，活動仍在；Google 需重新授權。
6. 記錄日期、網址、裝置、結果與未通過項目於下方。

## 驗收紀錄

| 日期 | 項目 | 結果 |
| --- | --- | --- |
| 2026-11-19 | 本機 Windows、Node.js 24.22.3：`npm.cmd run typecheck` | 伺服器與網頁型別檢查通過 |
| 2026-11-19 | `npm.cmd run test` | 25 個測試檔、62 項全數通過（含新增 `cloud-deployment.test.ts` 8 項；既有測試不變） |
| 2026-11-19 | `npm.cmd run build` | 網頁建置成功 |
| 2026-11-19 | 雲端模式冒煙測試（`PUBLIC_ORIGIN=https://smoke.example`、`PORT=18080`、暫存 SQLite，以 curl 帶 Host／Origin） | `/healthz` 200；首頁、`/teacher`、`/student` 200 且注入 https 網址；錯誤 Host 403；註冊 201；登入 Cookie 含 `Secure`；建立活動 201；學生加入 201（Cookie 含 `Secure`）；未設定 Google 時授權回 503 `GOOGLE_NOT_CONFIGURED`；錯誤 Origin 403 |
| 2026-11-19 | 部署至 Azure（Azure for Students、Japan East、F1、Node 24 LTS）：`ncu-buzzer-tlg6` | 部署成功；`/healthz` 200；`/teacher` 200 且注入 https 網址；前端 JS 200；http 自動 301 轉 https；錯誤密碼登入 401；偽造 Origin 403；錯誤活動代碼 400 |
| 2026-11-19 | 合併 main（信心下注、優先作答與本組總分）後重新部署 | typecheck 通過；vitest 38 檔 83 項通過；線上 `/healthz`、`/teacher` 200，前端 bundle 與本機建置一致；002 migration 於 Azure 正常套用 |
| 2026-11-19 | Google Cloud 專案 `software-515012` 建立「網頁應用程式」用戶端（回呼 `https://ncu-buzzer-tlg6.azurewebsites.net/oauth/google/callback`），組員以 `az webapp config appsettings set` 自 JSON 寫入 ID／密鑰；設定 `SHEETS_ALLOWED_SPREADSHEET_IDS` 為兩份測試表 | 設定名稱與用戶端 ID 核對正確；網站重啟後 `/healthz` 200 |
| 2026-11-19 | 線上人工驗收：老師註冊登入 → 建立活動 → 授權 Google | 按鈕導向 accounts.google.com；以測試使用者同意後 303 回到原活動頁並顯示「Google 授權完成」（US2-1） |
| 2026-11-19 | 線上匯入單題版（`10JdCM…`） | 6 題：1→G5、2→G7、3→G9、4→G11、5→G13、6→G15，與基線一致（SC-002 匯入部分） |
| 2026-11-19 | 線上匯入題組版（`1L-_jQ…`） | 6 題：1（1）→H5、1（2）→H6、2（1）→H8、2（2）→H9、3→G11、4→G13，與基線一致（SC-002 匯入部分） |
| 已驗收（依本人回報，2026-11-29） | 1 老師＋2 組不同裝置走完 F-01～F-15，並重啟網站後資料保留（T014） | 本人人工驗收完成；線上寫回測試副本並還原的紀錄未另行留存 |

## 已知限制

- 只能一個執行個體（不要開啟水平擴充）。
- 重新部署／重啟會清除記憶體中的 Google 權杖與收件佇列；請勿在搶答進行中部署。
- 老師註冊頁在公開網址上任何人都能開啟；各老師只能看到自己的活動。
