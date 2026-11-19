# 分工 B 網頁與 Google Sheets 整合

本檔由 [tasks.md](tasks.md) 擷取，沿用原任務編號與階段。勾選進度、完整依賴及改動以主清單為準。共同任務兩份都列出。另見[分工 A](tasks-a.md)。


## Phase 1: Setup (Shared Infrastructure)

- [X] T003 [P] B：`tests/fixtures/guided-notes/expected-mapping.json` 已核對單題版與題組版各 6 個答案格。依 `specs/001-classroom-buzzer-flow/contracts/guided-notes.md` 與 `specs/001-classroom-buzzer-flow/contracts/http.md`，記錄兩組對共用樣本、題號與作答標記、6 位活動代碼及學生自行輸入組名的確認結果（2026-11-17 兩組已確認）；線上讀寫另由 T033 驗證。[F-02] [F-03] [F-04] [F-09]
- [X] T004 [P] B：依 T001 建立嚴格 TypeScript、Vite UI 與 Vitest 設定 `apps/web/tsconfig.json`、`apps/web/vite.config.ts`、`apps/web/src/main.tsx`。

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T006 [P] B：在 `apps/web/src/api/fixtures.ts` 建立共用角色視圖、三階段、送出成功及錯誤的合成範例，與 A 先對齊 HTTP 契約；後續作為 UI 測試替身。

## Phase 3: User Story 1 - 老師準備活動、學生分組加入 (Priority: P1)

- [X] T010 [P] [US1] B：依 T003 在 `tests/integration/sheets-import.test.ts` 先寫兩種版面各 6 題與 12 個答案格、平移後座標、跨主題的同名子題、同主題重複子題、缺格或多候選格、題組誤填預期題數 4、讀取權限失敗與保留既有匯入的 Sheets 契約測試；同時在 `tests/integration/sheets-oauth.test.ts` 先以替身測試授權成功、JSON 缺失或格式錯誤、拒絕同意、逾時、無效或重放 state、權杖失效、未核准表 ID、學生越權與不洩漏敏感值。[F-03] [F-04]
- [X] T011 [P] [US1] B：以 T006 在 `apps/web/src/prepare.test.tsx` 先寫成功登入、匯入及輸入活動代碼與組名，和無效加入、匯入提示、等待時不可送答的介面測試。[F-01]～[F-04] [F-10]
- [X] T013 [US1] B：依 T010 在 `apps/server/src/sheets/oauth.ts` 驗證 `SHEETS_OAUTH_CLIENT_PATH` 所指的 Desktop app JSON，從老師主機開啟系統瀏覽器，使用短時效 loopback 回呼、S256 PKCE、一次性 state 與 Sheets 讀寫權限；取消或失效可重新授權。「回呼 state 和 PKCE verifier 僅在授權期間存在，權杖只在授權程序記憶體中。Activity、Session 及 ExportAttempt 不保存 Google 憑證或權杖。」在 `apps/server/src/sheets/import.ts` 接授權客戶端、驗證 `SHEETS_ALLOWED_SPREADSHEET_IDS` 後動態定位：讀取表頭、網格偏移與合併區，單題取答格左上格，子題在主題合併跨度內按同列標記選相鄰答案格，分隔列跳過；產生完整 questionNo、工作表列序及版面指紋。題數或對應不明時列出受影響題號。[F-03] [F-04]
- [X] T014 [P] [US1] B：依 T011 在 `apps/web/src/teacher/Prepare.tsx`、`apps/web/src/student/Join.tsx` 實作老師登入與準備畫面、學生輸入活動代碼與組名並等候、正確錯誤提示。[F-01]～[F-04] [F-10]
- [X] T015 [US1] B：待 T012～T014 完成，在 `apps/server/src/sheets/import-route.ts` 接上老師授權與活動交易，寫入前重查準備階段，驗證失敗保留原有效對應；接介面，將未授權或權限不足轉為可採取行動的訊息。驗證學生入口無法開始授權或讀表，並執行 T009～T011。[F-03] [F-04]

## Phase 4: User Story 2 - 同步開放與公平收件 (Priority: P1)

- [X] T017 [P] [US2] B：在 `apps/web/src/live.test.tsx` 先寫自動進入作答、進度更新、只看本組、201／409／429／503 正確顯示，忙碌時不得顯示已送出。[F-05] [F-07] [F-10] [F-11] [F-13] [F-15]
- [X] T021 [US2] B：依 T017，在 `apps/web/src/api/useActivityView.ts`、`apps/web/src/teacher/Live.tsx`、`apps/web/src/student/Answer.tsx` 實作 500ms 帶抖動輪詢、錯誤退避、老師進度與學生送答回饋，列表與送答均保留完整子題識別，先接替身再和 T019/T020 整合。[F-05] [F-07] [F-10] [F-11] [F-13] [F-15]
- [X] T022 [US2] 共同：完成 T019～T021 後，在 `tests/integration/live-flow.test.ts` 驗證老師可看到進度、開始前不收、開始後可收、有界順序與各角色回應；測試 T016～T017 並記錄結果。[SC-002] [SC-003] [F-14]

## Phase 5: User Story 3 - 停止搶答並將結果寫回原表 (Priority: P1)

- [X] T024 [P] [US3] B：在 `tests/integration/sheets-export.test.ts` 先寫 RAW 原格批次寫回、兩版面逐題格位、子題標記／未作答格／非目標格不變、表頭／合併範圍／標記或原值變更時拒絕寫回、OAuth 拒絕或失效、非核准表拒絕、失敗保留活動結果、逾時讀回與不盲重試的契約測試。[F-04] [F-09]
- [X] T025 [P] [US3] B：在 `apps/web/src/results.test.tsx` 先寫結束自動轉結果、未作答、匯出成功及待查核狀態。[F-06] [F-08] [F-09] [F-12] [F-15]
- [X] T027 [US3] B：依 T024 在 `apps/server/src/sheets/export.ts` 實作共用 T013 的 OAuth 客戶端與表 ID 白名單、原表識別、版面指紋及目標原值核對；依完整 questionNo 只把各題成功答案 RAW 寫入該題目標格、讀回及逾時查核，先用快照替身及測試資料。[F-04] [F-09]
- [X] T028 [P] [US3] B：依 T025 在 `apps/web/src/teacher/Results.tsx`、`apps/web/src/student/Results.tsx` 實作結果與老師寫回提示，先用測試替身。[F-08] [F-09] [F-12] [F-15]
- [X] T029 [US3] B：待 T026～T028 完成，在 `apps/server/src/sheets/export-route.ts` 接老師角色與唯讀快照，避免同活動並行寫回，持久化 ExportAttempt；外部 I/O 不佔作答 FIFO。接上兩端介面、執行 T023～T025。[F-09] [F-12]

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T033 B：依 T029 在 `specs/001-classroom-buzzer-flow/quickstart.md` 記錄同機多分頁與實際展示區網的兩支手機驗收（若手機不適用，記錄原因）；依本機 OAuth 驗收流程記錄命令與結果。由本人在系統瀏覽器登入並同意，先讀單題版及題組版各 6 題並比對 12 個格位；任一失敗即停止寫回。兩份通過後，由老師指定可編輯測試副本，完成活動後寫回、讀回並還原測試格，核對非目標格、未作答格與子題標記皆保留；重演開始前遮蔽密碼與活動代碼、作答期間停止投影、結束後用原結果畫面投影。[SC-001]～[SC-006]
- [ ] T034 共同：在 `specs/001-classroom-buzzer-flow/quickstart.md` 彙整 `npm.cmd run test`、`npm.cmd run test:integration`、兩個負載指令、OAuth 授權及線上讀寫驗收的實際命令與結果；對照 [F-01]～[F-15]、[SC-001]～[SC-008]；逐一比對程式與 `diagrams/classroom-components.puml`、`diagrams/classroom-classes.puml`、`diagrams/classroom-sequence.puml`，記錄程式位置、測試及結果；一併核對收件排程補充圖。修正差異後重驗，若圖有更新，使用 PlantUML CLI 同步輸出對應 PNG。未達驗收保留未完成狀態，PR 及提交標註 F 編號。[SC-006]

## 開工與交接

- T003 的 12 個格位已完成核對，先請兩組確認共用規則。先用 T006 的合成回應開發畫面。T015 等 A 的 T012 和自己的 T013／T014。
- T021 先用替身，完成後與 A 的 T019／T020 一起驗證 T022。T029 等 A 的 T026 及自己的 T027／T028；完成手機與 Sheets 驗收 T033，再共同做 T034。

個人任務 16 項、共同任務 2 項。

選做功能若獲兩組同意，再依[選做分工與驗收草案](tasks.md#待兩組確認的選做分工)排入後續實作。
