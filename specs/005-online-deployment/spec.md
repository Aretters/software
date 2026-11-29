# Feature Specification — 線上部署（Azure）

**Feature Branch** `004-online-deployment`（規格編號因與組員的 `specs/004-remaining-bonus` 重複，於 2026-11-20 改為 005；git branch 名稱維持不變）
**Created** 2026-11-19
**Status** Implemented — 已部署於 Azure App Service（https://ncu-buzzer-tlg6.azurewebsites.net），自動化測試通過（tasks 15/16）；T014 雲端 1 老師＋2 組不同裝置人工驗收待執行
**Input** 將搶答系統部署到 Azure，讓老師與學生不必在同一台電腦或同一個區網，也能用瀏覽器連上同一場活動。

> 專題說明指出「不必架設可供其他設備連線的伺服器」。本功能屬於加值項目，**不得改變核心功能 F-01～F-15 的行為**；
> 未設定雲端參數時，系統必須維持原本的本機雙入口模式。

## User Scenarios & Testing *(mandatory)*

### User Story 1 — 師生透過公開網址進行搶答 (Priority: P1)

老師把一個 HTTPS 網址投影或貼給學生，學生用自己的手機或電腦打開即可加入；老師也能在任何電腦登入老師端。

**Why this priority** 這是部署的目的；沒有它其他項目都沒有意義。
**Independent Test** 在部署好的網址，用一個老師分頁與兩個不同裝置的學生走完：登入 → 建立活動 → 加入 → 開始 → 送答 → 結束 → 查看結果。

**Acceptance Scenarios**

1. **Given** 已部署並設定 `PUBLIC_ORIGIN`，**When** 學生開啟 `https://<app>/student`，**Then** 可輸入活動代碼與組名加入。[FR-001] [F-02]
2. **Given** 同一網址，**When** 老師開啟 `https://<app>/teacher`，**Then** 首頁顯示可進入老師端，並可註冊／登入。[FR-001] [F-01]
3. **Given** 老師開始搶答，**When** 兩組學生在不同裝置送答，**Then** 階段同步、搶答順位、他組隔離與本機模式一致。[FR-002] [F-05]～[F-15]
4. **Given** 要求的 Host 或 Origin 不是 `PUBLIC_ORIGIN`，**When** 送出會改變狀態的要求，**Then** 回 403 且不改變資料。[FR-003]

### User Story 2 — 雲端上的 Google 試算表授權 (Priority: P1)

老師在雲端版按「授權 Google 試算表」，瀏覽器前往 Google 同意後回到原本頁面，即可匯入與寫回。

**Why this priority** F-03、F-09 依賴 Google 授權；原本的「電腦版應用程式」流程只能在伺服器本機開瀏覽器，雲端無法使用。
**Independent Test** 在雲端版授權後匯入兩份範本並寫回測試副本，比對格位。

**Acceptance Scenarios**

1. **Given** 老師已登入，**When** 按授權，**Then** 伺服器回傳 Google 授權網址，瀏覽器前往；同意後回到原本的老師頁面並提示授權完成。[FR-004]
2. **Given** 回呼的 state 不存在、過期（10 分鐘）或已使用過，**When** Google 導回，**Then** 不保存任何權杖，回到老師頁並提示授權失敗。[FR-005]
3. **Given** 老師 A 完成授權，**When** 老師 B 匯入，**Then** B 仍須自行授權；權杖不跨老師共用。[FR-005] [F-03]

### User Story 3 — 可重複的部署與資料保存 (Priority: P2)

組員依文件執行一支部署腳本就能建立或更新 Azure 網站，重新啟動後活動資料仍在。

**Independent Test** 依 quickstart 部署，建立活動後在 Azure 重新啟動網站，再登入確認活動仍在。

**Acceptance Scenarios**

1. **Given** 已登入 Azure CLI，**When** 執行部署腳本，**Then** 建立資源群組、App Service 方案、Node 24 網站，設定應用程式設定並上傳程式。[FR-006]
2. **Given** 網站重新啟動，**When** 老師再次登入，**Then** 原本的老師帳號與活動仍存在（Google 權杖需重新授權）。[FR-007]
3. **Given** 任何機敏值（老師密碼雜湊、OAuth client secret），**When** 檢查 repo、部署腳本與前端成品，**Then** 皆找不到該值。[FR-008]

### Edge Cases

- `PUBLIC_ORIGIN` 不是 https、含路徑／查詢字串、或格式錯誤：啟動失敗並顯示可修正的訊息。
- 雲端模式缺少 Google OAuth client ID／secret：系統仍可啟動（可用合成或已匯入的活動），授權按鈕回傳明確錯誤。
- `returnTo` 必須是 `/teacher` 開頭的站內路徑，否則改用 `/teacher`，避免開放式重新導向。
- Azure 健康檢查可能使用內部 Host；`/healthz` 只回 `{ok:true}`，不受 Host 檢查限制且不含任何資料。
- 網站只能跑**單一執行個體**（授權 state、權杖、收件 FIFO 都在記憶體；SQLite 使用獨占鎖定）。
- 重新啟動或重新部署時，記憶體中的 Google 權杖消失，老師需重新授權（與本機模式相同）。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 [F-01] [F-02]** 設定 `PUBLIC_ORIGIN` 後，系統以單一 HTTP 入口監聽 `0.0.0.0:$PORT`，同時提供 `/teacher*` 與 `/student*`，老師端在公開網址可用。
- **FR-002 [F-05]～[F-15]** 雲端模式重用相同的路由、收件 FIFO、判定與視圖，不改核心規則。
- **FR-003 [F-01] [F-13]** 雲端模式驗證 Host＝`PUBLIC_ORIGIN` 的主機、非 GET 要求 Origin＝`PUBLIC_ORIGIN` 且為 JSON；老師與學生 Cookie 以 Path 分離並加上 `Secure`。
- **FR-004 [F-03] [F-09]** 雲端模式以 Google OAuth「網頁應用程式」授權碼流程（PKCE＋state）取得權杖，回呼網址為 `PUBLIC_ORIGIN/oauth/google/callback`。
- **FR-005** OAuth state 一次性、10 分鐘到期，綁定發起的老師；權杖只存在該老師的 Google client 記憶體中。
- **FR-006** 提供 PowerShell 部署腳本與步驟文件，使用 Azure CLI 建立／更新 App Service（Linux、Node 24）。
- **FR-007** 資料庫預設存於 App Service 永久儲存 `/home/data`；雲端模式使用 SQLite 獨占鎖定以避免網路檔案系統的共享記憶體問題。
- **FR-008** 機敏設定只透過 App Service 應用程式設定（環境變數）提供，部署腳本以隱藏輸入讀取，不寫入檔案或版本控制。
- **FR-009** 未設定 `PUBLIC_ORIGIN` 時，啟動行為、連接埠、Host 檢查、Desktop OAuth 與既有測試完全不變。

### Key Entities

- **DeploymentConfig**：`local`（老師／學生連接埠、學生 IP）或 `cloud`（公開來源、連接埠）。
- **PendingGrant**：state → PKCE verifier、老師 ID、返回路徑、到期時間；只存在記憶體。

## Success Criteria *(mandatory)*

- **SC-001** 在公開網址以 1 位老師＋至少 2 組不同裝置學生完成 F-01～F-15 驗收清單。
- **SC-002** 雲端版 Google 授權後，兩份範本的 12 個格位匯入與寫回結果與本機模式一致。
- **SC-003** 網站重新啟動後，老師帳號與活動資料保留。
- **SC-004** 自動化測試涵蓋：設定解析（正常與錯誤）、雲端入口 Host／Origin／健康檢查、Secure Cookie、OAuth state 一次性／過期／錯誤、回呼導向；既有測試全數通過。

## Assumptions

- 使用 Azure App Service（Linux）＋ Node 24 LTS；方案建議 B1（學生方案額度可支付），F1 免費方案每日 CPU 分鐘數有限，只適合短暫展示。
- Azure 帳號、資源建立、Google Cloud OAuth 用戶端皆由組員本人以自己的帳號操作。
- 兩小組的「功能一致」要求針對 F-01～F-15 與選做功能；部署屬於執行環境，不改變系統功能，但仍會通知 OpenSpec 組。

## Clarifications

### Session 2026-11-29（/speckit.clarify 004-online-deployment）

- Q: 本 feature 的範圍？ → A: 只做 server 部署。加分功能 E-01～E-11 暫不納入，由組員負責。
- Q: 部署平台？ → A: Azure（https://azure.microsoft.com/zh-tw）。沿用 App Service（Linux）＋ Node 24 LTS。
- Q: Git 規則？ → A: 所有工作在新 branch 進行並開 Pull Request；絕不 push 到 `main`／`master`，絕不 force push。
- **[NEEDS CLARIFICATION]** Assumptions 寫「Azure 帳號、資源建立、Google Cloud OAuth 用戶端皆由組員本人操作」，與本次回答「由我負責 server 架設」衝突。請確認由誰持有 Azure 與 OAuth 操作權，並更新 Assumptions。
