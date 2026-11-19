# 分工 A 伺服器核心與負載測試

本檔由 [tasks.md](tasks.md) 擷取，沿用原任務編號與階段。勾選進度、完整依賴及改動以主清單為準。共同任務兩份都列出。另見[分工 B](tasks-b.md)。


## Phase 1: Setup (Shared Infrastructure)

- [X] T001 A：在 `package.json`、`package-lock.json`、`apps/server/package.json`、`apps/web/package.json` 建立 Node 24／npm workspaces，鎖定 Fastify、React、Vite、SQLite、Google Sheets 用戶端及 Vitest 依賴；提供開發與測試命令。
- [X] T002 [P] A：在 `.gitignore`、`.env.example` 排除實際環境設定、本機 OAuth JSON（`credentials/google-oauth-client.json`）、暫存 SQLite/WAL、建置及報告產物；範例只給非機敏變數名稱與佔位值。

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T005 [P] A：實作 `apps/server/db/001-core.sql`，逐字落實：「預先授權帳號識別與伺服器端密碼雜湊設定；不儲存明碼。」、「phase 只可準備→作答→結果。」、「正規化後組名在活動唯一，開始後凍結。」、「token 雜湊、角色、有效期限；學生綁定一個 activityId 與 groupId，多個 session 可同組。」、「活動內題目識別與目標格各自唯一。」新增 mainNo、subNo（可空）；「主題號和可選子題號正規化為無前導零的正整數表示，單題如 `1`，子題如 `1（1）`。」以字串 questionNo 建立提交外鍵、「同活動組別題號唯一；活動內收件序號唯一。」及「狀態（待確認／成功／已知失敗／結果未知）；不得含外部憑證。」其中老師雜湊從環境讀取，不寫進 migration。[F-01] [F-02] [F-04] [F-09] [F-11] [F-14]
- [X] T007 A：在 `apps/server/src/db/writer.ts` 接好 T005 的單一 SQLite WAL worker、短交易、測試暫存 DB 與資料存取介面；SQLite 檔案限本機磁碟。[F-06] [F-11] [F-14]
- [X] T008 A：在 `apps/server/src/http/bootstrap.ts` 建立同一程序的雙入口與各自容量；老師只綁 loopback，學生預設 loopback、展示才綁指定區網 IP；驗證 Host、同源 Origin 及 JSON。禁止記錄答案、原始輸入、Cookie、登入與加入憑據；預留 B 的 Sheets 路由掛載點。[F-01] [F-13] [NFR-001]

## Phase 3: User Story 1 - 老師準備活動、學生分組加入 (Priority: P1)

- [X] T009 [P] [US1] A：先在 `tests/integration/prepare-auth.test.ts` 寫老師登入／建立活動、學生加入、跨入口越權、同名同組、不同名建組、同時建組去重、空白組名、錯誤代碼及開始後拒絕加入的契約測試。[F-01] [F-02] [F-10] [F-13]
- [X] T012 [US1] A：在 `apps/server/src/auth/session.ts`、`apps/server/src/activity/prepare.ts`、`apps/server/src/http/prepare-routes.ts` 實作環境授權帳號驗證、隔離會話 Cookie、建立活動、產生 6 位活動代碼、依活動及組名原子建組或加入、加入防試探限制與固定組別授權；輸入錯誤不改狀態。[F-01] [F-02] [F-13]

## Phase 4: User Story 2 - 同步開放與公平收件 (Priority: P1)

- [X] T016 [P] [US2] A：在 `tests/integration/submission-contract.test.ts` 先寫開始前拒絕、正常收件、同組分別提交 1（1）及 1（2）成功、重送 1（1）回 409、未知完整題號回 400、同組雙端競速、同時間顯示、交易失敗不回成功、非本組資料及版本隔離、限額不入列測試。[F-05] [F-07] [F-10] [F-11] [F-13]～[F-15] [NFR-001]
- [X] T018 [US2] A：依 T016 在 `apps/server/src/admission/fifo.ts`、`apps/server/src/admission/limits.ts` 實作完整合格請求先入列再做非同步操作；4 KiB、512 字元、會話突發／每秒 2、活動突發／每秒 60、64 筆作答加 4 位老師保留槽；限額拒絕不保留順位，讀取用獨立限額。[F-11] [F-14] [NFR-001]
- [X] T019 [US2] A：依 T018 在 `apps/server/src/activity/receive.ts`、`apps/server/src/http/live-routes.ts` 接開始及送答，檢查組別、完整的 questionNo 字串、答案、階段；按同活動、同組、同可作答題去重；按伺服器 FIFO 定序，commit 後才回 201，重送回 409 且不修改舊資料。[F-05] [F-10] [F-11] [F-14]
- [X] T020 [US2] A：依 T019 在 `apps/server/src/activity/views.ts`、`apps/server/src/http/view-routes.ts` 建立角色專屬快照與 ETag；他組作答不得改本組版本或資料，老師才有即時各組資料。[F-07] [F-13] [F-15]
- [X] T022 [US2] 共同：完成 T019～T021 後，在 `tests/integration/live-flow.test.ts` 驗證老師可看到進度、開始前不收、開始後可收、有界順序與各角色回應；測試 T016～T017 並記錄結果。[SC-002] [SC-003] [F-14]

## Phase 5: User Story 3 - 停止搶答並將結果寫回原表 (Priority: P1)

- [X] T023 [P] [US3] A：在 `tests/integration/end-results.test.ts` 先寫關閉不能插隊、關閉後拒收、各子題依 receiptSeq 獨立排名及未作答、老師／學生結果一致、超載仍可關閉的契約測試。[F-06] [F-08] [F-12] [F-14] [F-15] [NFR-001]
- [X] T026 [US3] A：在 `apps/server/src/activity/end.ts`、`apps/server/src/http/end-route.ts` 接同一 FIFO 結束交易，建立截止點與唯讀勝者快照，從同一結果提供老師／學生結果及匯出讀取。[F-06] [F-08] [F-12] [F-14] [F-15]

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T030 [P] A：在 `tests/load/classroom.ts` 建立隔離測試服務的正常負載：40 端、10 組、3 輪、每輪 1 秒內送出；驗證 10/30、p95 ≤2 秒及階段／進度同步。[SC-002] [SC-007]
- [X] T031 [P] A：在 `tests/load/overload.ts` 建立 80+ 會話、60 秒固定到達率（初始 160 次／秒）的容量保護測試，獨立驗證退載後 5 秒恢復與尖峰中老師結束；含重送、超大資料、程序存活與 DB 資料／順位不變。[NFR-001] [SC-008]
- [X] T032 A：在 `tests/load/run.ts` 接合 T030/T031，接 `package.json` 負載命令；只允許自建 loopback 測試服務、合成資料與 Sheets 替身。記錄實際速率、回應、逾時、產生器未送出與恢復時間，執行兩個 profile。
- [ ] T034 共同：在 `specs/001-classroom-buzzer-flow/quickstart.md` 彙整 `npm.cmd run test`、`npm.cmd run test:integration`、兩個負載指令、OAuth 授權及線上讀寫驗收的實際命令與結果；對照 [F-01]～[F-15]、[SC-001]～[SC-008]；逐一比對程式與 `diagrams/classroom-components.puml`、`diagrams/classroom-classes.puml`、`diagrams/classroom-sequence.puml`，記錄程式位置、測試及結果；一併核對收件排程補充圖。修正差異後重驗，若圖有更新，使用 PlantUML CLI 同步輸出對應 PNG。未達驗收保留未完成狀態，PR 及提交標註 F 編號。[SC-006]

## 開工與交接

- T001 與 T004 已完成，兩組先完成 T003 的規則確認。T008 提供 Sheets 掛載點；T012、T019／T020、T026 分別交付準備、收件、結果介面。
- T022 等 B 的 T021；T029 合流後執行 T030～T032。與 B 的 T033 都完成後共同做 T034。

個人任務 16 項、共同任務 2 項。

選做功能若獲兩組同意，再依[選做分工與驗收草案](tasks.md#待兩組確認的選做分工)排入後續實作。
