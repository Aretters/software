# Tasks: 課堂搶答系統核心流程

**Input**: [規格](spec.md)、[計畫](plan.md)、[研究](research.md)、[資料模型](data-model.md)、[HTTP 契約](contracts/http.md)、[學習單契約](contracts/guided-notes.md)、[驗證指南](quickstart.md)。

**Tests**: 憲章要求每項功能有正常與邊界自動化測試；每個故事先寫契約與驗收測試，再實作並執行。

**Organization**: A＝伺服器核心與負載；B＝網頁與 Sheets；共同＝二人確認或交叉驗收。[A 分工](workstream-a-server.md)／[B 分工](workstream-b-web-sheets.md)。

## Format: ID P Story Description

[P] 僅表示可和同批不同檔案工作並行；需先滿足列出的依賴。故事以 [US1]～[US3] 標示；共用功能用 F 編號追溯。

## Path Conventions

下列路徑相對儲存庫根目錄；預計新建的路徑也用完整相對路徑標示。

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 A：在 `package.json`、`package-lock.json`、`apps/server/package.json`、`apps/web/package.json` 建立 Node 24／npm workspaces，鎖定 Fastify、React、Vite、SQLite、Google Sheets 用戶端及 Vitest 依賴；提供開發與測試命令。
- [X] T002 [P] A：在 `.gitignore`、`.env.example` 排除實際環境設定、本機 OAuth JSON（`credentials/google-oauth-client.json`）、暫存 SQLite/WAL、建置及報告產物；範例只給非機敏變數名稱與佔位值。
- [X] T003 [P] B：`tests/fixtures/guided-notes/expected-mapping.json` 已核對單題版與題組版各 6 個答案格。依 `specs/001-classroom-buzzer-flow/contracts/guided-notes.md` 與 `specs/001-classroom-buzzer-flow/contracts/http.md`，記錄兩組對共用樣本、題號與作答標記、6 位活動代碼及學生自行輸入組名的確認結果（2026-11-17 兩組已確認）；線上讀寫另由 T033 驗證。[F-02] [F-03] [F-04] [F-09]
- [X] T004 [P] B：依 T001 建立嚴格 TypeScript、Vite UI 與 Vitest 設定 `apps/web/tsconfig.json`、`apps/web/vite.config.ts`、`apps/web/src/main.tsx`。

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T005 [P] A：實作 `apps/server/db/001-core.sql`，逐字落實：「預先授權帳號識別與伺服器端密碼雜湊設定；不儲存明碼。」、「phase 只可準備→作答→結果。」、「正規化後組名在活動唯一，開始後凍結。」、「token 雜湊、角色、有效期限；學生綁定一個 activityId 與 groupId，多個 session 可同組。」、「活動內題目識別與目標格各自唯一。」新增 mainNo、subNo（可空）；「主題號和可選子題號正規化為無前導零的正整數表示，單題如 `1`，子題如 `1（1）`。」以字串 questionNo 建立提交外鍵、「同活動組別題號唯一；活動內收件序號唯一。」及「狀態（待確認／成功／已知失敗／結果未知）；不得含外部憑證。」其中老師雜湊從環境讀取，不寫進 migration。[F-01] [F-02] [F-04] [F-09] [F-11] [F-14]
- [X] T006 [P] B：在 `apps/web/src/api/fixtures.ts` 建立共用角色視圖、三階段、送出成功及錯誤的合成範例，與 A 先對齊 HTTP 契約；後續作為 UI 測試替身。
- [X] T007 A：在 `apps/server/src/db/writer.ts` 接好 T005 的單一 SQLite WAL worker、短交易、測試暫存 DB 與資料存取介面；SQLite 檔案限本機磁碟。[F-06] [F-11] [F-14]
- [X] T008 A：在 `apps/server/src/http/bootstrap.ts` 建立同一程序的雙入口與各自容量；老師只綁 loopback，學生預設 loopback、展示才綁指定區網 IP；驗證 Host、同源 Origin 及 JSON。禁止記錄答案、原始輸入、Cookie、登入與加入憑據；預留 B 的 Sheets 路由掛載點。[F-01] [F-13] [NFR-001]

## Phase 3: User Story 1 - 老師準備活動、學生分組加入 (Priority: P1)

**Goal**：老師登入、建立活動並取得活動代碼、匯入題號，學生免帳號輸入活動代碼與組名加入並等待。

**Independent Test**：老師完成 Google OAuth 並匯入兩種版面、兩組學生正確加入；各版皆匯入 6 題；錯誤組別、未授權及格位不明均被阻擋。

### Tests for User Story 1

- [X] T009 [P] [US1] A：先在 `tests/integration/prepare-auth.test.ts` 寫老師登入／建立活動、學生加入、跨入口越權、同名同組、不同名建組、同時建組去重、空白組名、錯誤代碼及開始後拒絕加入的契約測試。[F-01] [F-02] [F-10] [F-13]
- [X] T010 [P] [US1] B：依 T003 在 `tests/integration/sheets-import.test.ts` 先寫兩種版面各 6 題與 12 個答案格、平移後座標、跨主題的同名子題、同主題重複子題、缺格或多候選格、題組誤填預期題數 4、讀取權限失敗與保留既有匯入的 Sheets 契約測試；同時在 `tests/integration/sheets-oauth.test.ts` 先以替身測試授權成功、JSON 缺失或格式錯誤、拒絕同意、逾時、無效或重放 state、權杖失效、未核准表 ID、學生越權與不洩漏敏感值。[F-03] [F-04]
- [X] T011 [P] [US1] B：以 T006 在 `apps/web/src/prepare.test.tsx` 先寫成功登入、匯入及輸入活動代碼與組名，和無效加入、匯入提示、等待時不可送答的介面測試。[F-01]～[F-04] [F-10]

### Implementation for User Story 1

- [X] T012 [US1] A：在 `apps/server/src/auth/session.ts`、`apps/server/src/activity/prepare.ts`、`apps/server/src/http/prepare-routes.ts` 實作環境授權帳號驗證、隔離會話 Cookie、建立活動、產生 6 位活動代碼、依活動及組名原子建組或加入、加入防試探限制與固定組別授權；輸入錯誤不改狀態。[F-01] [F-02] [F-13]
- [X] T013 [US1] B：依 T010 在 `apps/server/src/sheets/oauth.ts` 驗證 `SHEETS_OAUTH_CLIENT_PATH` 所指的 Desktop app JSON，從老師主機開啟系統瀏覽器，使用短時效 loopback 回呼、S256 PKCE、一次性 state 與 Sheets 讀寫權限；取消或失效可重新授權。「回呼 state 和 PKCE verifier 僅在授權期間存在，權杖只在授權程序記憶體中。Activity、Session 及 ExportAttempt 不保存 Google 憑證或權杖。」在 `apps/server/src/sheets/import.ts` 接授權客戶端、驗證 `SHEETS_ALLOWED_SPREADSHEET_IDS` 後動態定位：讀取表頭、網格偏移與合併區，單題取答格左上格，子題在主題合併跨度內按同列標記選相鄰答案格，分隔列跳過；產生完整 questionNo、工作表列序及版面指紋。題數或對應不明時列出受影響題號。[F-03] [F-04]
- [X] T014 [P] [US1] B：依 T011 在 `apps/web/src/teacher/Prepare.tsx`、`apps/web/src/student/Join.tsx` 實作老師登入與準備畫面、學生輸入活動代碼與組名並等候、正確錯誤提示。[F-01]～[F-04] [F-10]
- [X] T015 [US1] B：待 T012～T014 完成，在 `apps/server/src/sheets/import-route.ts` 接上老師授權與活動交易，寫入前重查準備階段，驗證失敗保留原有效對應；接介面，將未授權或權限不足轉為可採取行動的訊息。驗證學生入口無法開始授權或讀表，並執行 T009～T011。[F-03] [F-04]

## Phase 4: User Story 2 - 同步開放與公平收件 (Priority: P1)

**Goal**：學生無需重整即可進入作答；伺服器公平收件，老師看進度、學生只看本組。

**Independent Test**：以已準備 fixture 測兩組和同組雙端競速，檢查時限、內容隔離、受理順序及重送；同一組的不同子題可各自受理。

### Tests for User Story 2

- [X] T016 [P] [US2] A：在 `tests/integration/submission-contract.test.ts` 先寫開始前拒絕、正常收件、同組分別提交 1（1）及 1（2）成功、重送 1（1）回 409、未知完整題號回 400、同組雙端競速、同時間顯示、交易失敗不回成功、非本組資料及版本隔離、限額不入列測試。[F-05] [F-07] [F-10] [F-11] [F-13]～[F-15] [NFR-001]
- [X] T017 [P] [US2] B：在 `apps/web/src/live.test.tsx` 先寫自動進入作答、進度更新、只看本組、201／409／429／503 正確顯示，忙碌時不得顯示已送出。[F-05] [F-07] [F-10] [F-11] [F-13] [F-15]

### Implementation for User Story 2

- [X] T018 [US2] A：依 T016 在 `apps/server/src/admission/fifo.ts`、`apps/server/src/admission/limits.ts` 實作完整合格請求先入列再做非同步操作；4 KiB、512 字元、會話突發／每秒 2、活動突發／每秒 60、64 筆作答加 4 位老師保留槽；限額拒絕不保留順位，讀取用獨立限額。[F-11] [F-14] [NFR-001]
- [X] T019 [US2] A：依 T018 在 `apps/server/src/activity/receive.ts`、`apps/server/src/http/live-routes.ts` 接開始及送答，檢查組別、完整的 questionNo 字串、答案、階段；按同活動、同組、同可作答題去重；按伺服器 FIFO 定序，commit 後才回 201，重送回 409 且不修改舊資料。[F-05] [F-10] [F-11] [F-14]
- [X] T020 [US2] A：依 T019 在 `apps/server/src/activity/views.ts`、`apps/server/src/http/view-routes.ts` 建立角色專屬快照與 ETag；他組作答不得改本組版本或資料，老師才有即時各組資料。[F-07] [F-13] [F-15]
- [X] T021 [US2] B：依 T017，在 `apps/web/src/api/useActivityView.ts`、`apps/web/src/teacher/Live.tsx`、`apps/web/src/student/Answer.tsx` 實作 500ms 帶抖動輪詢、錯誤退避、老師進度與學生送答回饋，列表與送答均保留完整子題識別，先接替身再和 T019/T020 整合。[F-05] [F-07] [F-10] [F-11] [F-13] [F-15]
- [X] T022 [US2] 共同：完成 T019～T021 後，在 `tests/integration/live-flow.test.ts` 驗證老師可看到進度、開始前不收、開始後可收、有界順序與各角色回應；測試 T016～T017 並記錄結果。[SC-002] [SC-003] [F-14]

## Phase 5: User Story 3 - 停止搶答並將結果寫回原表 (Priority: P1)

**Goal**：關閉階段保護已收答案，兩端公布相同結果；老師寫回原學習單。

**Independent Test**：載入有兩組有效答案和一題無作答的 fixture，關閉後嘗試送答，核對兩端結果、原表變更與子題標記保留。

### Tests for User Story 3

- [X] T023 [P] [US3] A：在 `tests/integration/end-results.test.ts` 先寫關閉不能插隊、關閉後拒收、各子題依 receiptSeq 獨立排名及未作答、老師／學生結果一致、超載仍可關閉的契約測試。[F-06] [F-08] [F-12] [F-14] [F-15] [NFR-001]
- [X] T024 [P] [US3] B：在 `tests/integration/sheets-export.test.ts` 先寫 RAW 原格批次寫回、兩版面逐題格位、子題標記／未作答格／非目標格不變、表頭／合併範圍／標記或原值變更時拒絕寫回、OAuth 拒絕或失效、非核准表拒絕、失敗保留活動結果、逾時讀回與不盲重試的契約測試。[F-04] [F-09]
- [X] T025 [P] [US3] B：在 `apps/web/src/results.test.tsx` 先寫結束自動轉結果、未作答、匯出成功及待查核狀態。[F-06] [F-08] [F-09] [F-12] [F-15]

### Implementation for User Story 3

- [X] T026 [US3] A：在 `apps/server/src/activity/end.ts`、`apps/server/src/http/end-route.ts` 接同一 FIFO 結束交易，建立截止點與唯讀勝者快照，從同一結果提供老師／學生結果及匯出讀取。[F-06] [F-08] [F-12] [F-14] [F-15]
- [X] T027 [US3] B：依 T024 在 `apps/server/src/sheets/export.ts` 實作共用 T013 的 OAuth 客戶端與表 ID 白名單、原表識別、版面指紋及目標原值核對；依完整 questionNo 只把各題成功答案 RAW 寫入該題目標格、讀回及逾時查核，先用快照替身及測試資料。[F-04] [F-09]
- [X] T028 [P] [US3] B：依 T025 在 `apps/web/src/teacher/Results.tsx`、`apps/web/src/student/Results.tsx` 實作結果與老師寫回提示，先用測試替身。[F-08] [F-09] [F-12] [F-15]
- [X] T029 [US3] B：待 T026～T028 完成，在 `apps/server/src/sheets/export-route.ts` 接老師角色與唯讀快照，避免同活動並行寫回，持久化 ExportAttempt；外部 I/O 不佔作答 FIFO。接上兩端介面、執行 T023～T025。[F-09] [F-12]

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T030 [P] A：在 `tests/load/classroom.ts` 建立隔離測試服務的正常負載：40 端、10 組、3 輪、每輪 1 秒內送出；驗證 10/30、p95 ≤2 秒及階段／進度同步。[SC-002] [SC-007]
- [X] T031 [P] A：在 `tests/load/overload.ts` 建立 80+ 會話、60 秒固定到達率（初始 160 次／秒）的容量保護測試，獨立驗證退載後 5 秒恢復與尖峰中老師結束；含重送、超大資料、程序存活與 DB 資料／順位不變。[NFR-001] [SC-008]
- [X] T032 A：在 `tests/load/run.ts` 接合 T030/T031，接 `package.json` 負載命令；只允許自建 loopback 測試服務、合成資料與 Sheets 替身。記錄實際速率、回應、逾時、產生器未送出與恢復時間，執行兩個 profile。
- [X] T033 B：依 T029 在 `specs/001-classroom-buzzer-flow/quickstart.md` 記錄同機多分頁與實際展示區網的兩支手機驗收（若手機不適用，記錄原因）；依本機 OAuth 驗收流程記錄命令與結果。由本人在系統瀏覽器登入並同意，先讀單題版及題組版各 6 題並比對 12 個格位；任一失敗即停止寫回。兩份通過後，由老師指定可編輯測試副本，完成活動後寫回、讀回並還原測試格，核對非目標格、未作答格與子題標記皆保留；重演開始前遮蔽密碼與活動代碼、作答期間停止投影、結束後用原結果畫面投影。[SC-001]～[SC-006]
- [X] T034 共同：在 `specs/001-classroom-buzzer-flow/quickstart.md` 彙整 `npm.cmd run test`、`npm.cmd run test:integration`、兩個負載指令、OAuth 授權及線上讀寫驗收的實際命令與結果；對照 [F-01]～[F-15]、[SC-001]～[SC-008]；逐一比對程式與 `diagrams/classroom-components.puml`、`diagrams/classroom-classes.puml`、`diagrams/classroom-sequence.puml`，記錄程式位置、測試及結果；一併核對收件排程補充圖。修正差異後重驗，若圖有更新，使用 PlantUML CLI 同步輸出對應 PNG。未達驗收保留未完成狀態，PR 及提交標註 F 編號。[SC-006]

## Dependencies & Execution Order

### Phase Dependencies

```text
Setup → Foundation → US1 準備 → US2 收件 → US3 結果與寫回
                                        → Polish（待 US3 合流）
```

### User Story Dependencies

US2 正式合流使用 US1 的活動與會話；US3 使用 US2 收件交易及角色視圖。各故事可用種子資料獨立驗收；正式驗收才走全部流程。

### Within Each User Story

先寫測試，再實作；[P] 不略過依賴與角色契約。所有寫入驗證與外部秘密處理在伺服器執行。

### Parallel Opportunities

兩組已確認 T003，Phase 1 完成。T005/T006 可並行。T030/T031 可並行編寫；T032 整合並執行後與 T033 一起匯入 T034。T033 先驗證兩份線上表的讀取和格位，才在指定副本試寫。

## Parallel Example: User Story 1

基礎完成後，A 寫 T009；B 可先寫 T010 或 T011。之後 A 做 T012，B 做 T013、T014；最後交 T015 接線。T013 提供共用 OAuth 客戶端，供 T027 寫回使用。

## Parallel Example: User Story 2

US1 合流後，A 寫 T016、實作 T018～T020；B 同步先寫 T017，再用替身做 T021。兩線都完成才跑 T022。

## Parallel Example: User Story 3

US2 合流後，A 寫 T023、實作 T026；B 分別先寫 T024、T025，再用替身做 T027、T028。最後 T029 合流。

## Implementation Strategy

### MVP First

先以 US1 確認老師可準備活動、兩組可加入，這是第一個展示點。最小完整展示必須走完 US1＋US2＋US3；交付仍須通過負載與交叉驗收。

### Incremental Delivery

用兩組與已核對的範本格位建立測試替身，接入真實 Sheets 測試表及手機，最後執行容量驗收。

### Parallel Team Strategy

A 主責資料庫、權限、活動與負載；B 主責網頁及 Sheets 模組。A 維護共用伺服器入口及交易介面，B 維護兩條 Sheets 路由，避免同時編輯入口。兩份分工是同一實作內的責任線。

## Notes

核心實作任務涵蓋 F-01～F-15；已完成的基礎建置以勾選狀態為準，本機測試結果及尚待完成的線上與實體裝置驗收見 `quickstart.md`。

## 待兩組確認的選做分工

| 項目 | 目前提案 | 分工與驗收草案 |
| --- | --- | --- |
| E-02 優先作答 | 連續 3 題未成為搶答成功組，下一題有 3 秒優先作答。提案是多組達標時共用優先時段，以伺服器收件順位判定；時段結束後全班可答。搶到但答錯仍算有搶到。 | A 定義逐題開放、連續紀錄、優先時段與收件邊界。B 設計本組提示及倒數。驗收第 2／3 題邊界、同時達標、3 秒到期、未送答及優先權消耗後重新累計。 |
| E-04 信心下注 | 答對加下注分、答錯扣下注分、未判定暫不計分。建議在送答時鎖定下注，並避免同一判定重複計分。 | A 定義判定權限、結算及重複請求。B 設計下注、待判定與加扣分顯示。驗收答對、答錯、未判定及重複判定。 |
| 本組總分 | 作答中學生只看本組總分及本題加扣分，同組多支手機顯示一致。老師可看各組總分。 | A 定義伺服器總分與角色可見範圍。B 設計本組分數與老師檢視。驗收待判定時分數維持、判定後同步及他組分數隔離。 |

採用前兩組須對齊：E-02 哪些題納入連續紀錄、哪個動作開啟下一題、優先權何時消耗；E-04 下注範圍（例如 0／1／2）、基本分、負分及改判；活動結束後是否公開各組總分。確認後依序更新規格、PlantUML 圖與計畫，再產生實作任務。
