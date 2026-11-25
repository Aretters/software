# Tasks — 007 與 OpenSpec 組功能一致（第一階段）

**Input** [規格](spec.md)、[計畫](plan.md)、[資料模型](data-model.md)、[HTTP 契約](contracts/http.md)、`diagrams/openspec-parity-*` 三圖及 PNG。
**Tests** 每項功能至少一個正常與一個邊界案例；全套既有測試須持續通過。

## Phase 1 — Setup／Foundational

- [X] T001 依憲章第 VI 條建立 `diagrams/openspec-parity-components.puml`、`-classes.puml`、`-sequence.puml` 並以 PlantUML CLI 產生 PNG。
- [X] T002 建立 `apps/server/db/007-openspec-parity.sql` 與 `db/migrations.ts` 註冊：新增欄位、`question_correct_option`、`submission_option`、`activity_chat_message`、`activity_deletion`，並以帶 activity_deletion 條件的版本重建刪除保護觸發器；新增凍結觸發器保護 rules_edition、priority_enabled、previous_auto_match、wager_enabled。
- [X] T003 006 建立活動寫入 rules_edition=2；`classroomRules` 型別與活動檢視輸出 `rulesEdition`。

## Phase 2 — US1 題組整組計分（P1）

- [X] T004 [US1] `score-components.ts`：第 2 版整單位重算，分數寫在 head 小題。
- [X] T005 [US1] `teaching-submit.ts`：第 2 版同單位押注一致驗證。
- [X] T006 [US1] `results-resolver.ts`：第 2 版單位得主套用到所有小題。
- [X] T007 [US1] 前端 `QuestionAnswer.tsx`：第 2 版每單位一個下注欄。
- [X] T008 [US1] 測試 `tests/integration/parity-unit-scoring.test.ts`：比較文件 −3 分案例、全對 4／2／1、較早 pending 待確認、得主遞補。

## Phase 3 — US2 多選、押注開關、保底開關（P1）

- [X] T009 [US2] `questions.ts`：多選建立／更新、正解集合驗證；`unit-wager` 指令。
- [X] T010 [US2] `teaching-submit.ts`：多選提交與自動判定；押注關閉只接受 0。
- [X] T011 [US2] `priority-snapshot.ts`、`policy.ts`：保底開關與前場自動配對。
- [X] T012 [US2] 前端 `QuestionEditor.tsx`、`QuestionAnswer.tsx`、`ActivityRules.tsx`。
- [X] T013 [US2] 測試 `parity-question-types.test.ts`：多選對錯、無效集合、押注關閉、保底關閉、自動配對與無配對立即作答。

## Phase 4 — US3 逐題倒數（P1）

- [X] T014 [US3] `teaching-lifecycle.ts`：第 2 版逐題開題設單位截止、`expire-unit` 關題與最後一題結束。
- [X] T015 [US3] `deadline-scheduler.ts`：掃描到期單位並排入同一 FIFO。
- [X] T016 [US3] 前端單位倒數顯示。
- [X] T017 [US3] 測試 `parity-classroom-tools.test.ts`：每題重新計時、到期拒收、最後一題結束只一次、手動與到期競爭。

## Phase 5 — US4 前五名與聊天（P2）

- [X] T018 [US4] `top-five` 查詢；`chat.ts` 讀寫、去重、限制與結束刪除。
- [X] T019 [US4] 前端 `TopFive.tsx`、`Chat.tsx`，學生展開、老師收合。
- [X] T020 [US4] 測試 `parity-classroom-tools.test.ts`：五列與並列、他組資料不外洩、聊天權限、去重、結束後刪除。

## Phase 6 — US5 試算表自動寫回（P2）

- [X] T021 [US5] `display-outbox.ts`：after-close 模式的值與還原；`question-sheet-reference` 指令。
- [X] T022 [US5] 前端同步方式選擇與老師答案覆寫勾選。
- [X] T023 [US5] 測試 `parity-classroom-tools.test.ts`：未關題不寫、「答案（組名）」、判錯遞補、全錯還原、老師答案覆寫與取消。

## Phase 7 — US6 刪除活動（P2）

- [X] T024 [US6] `activity-delete.ts` 與 DELETE 路由。
- [X] T025 [US6] 前端確認視窗（取消為預設焦點、Escape 取消、需輸入活動名稱）。
- [X] T026 [US6] 測試 `parity-classroom-tools.test.ts`：各階段刪除、待查核拒絕、他人拒絕、前場引用清除。

## Phase 8 — US7 其他（P3）與收尾

- [X] T027 [US7] 老師進度表開題後秒數；第 2 版學生於關題後看到參考答案。
- [X] T028 全套測試、typecheck、build；核對三圖與程式一致並更新 acceptance.md。
- [X] T030 跟進 OpenSpec 組 f336010：第 2 版題組試算表候選改為整份提交遞補（display-outbox.ts）與對照測試。
- [ ] T029 人工驗收：線上 1 位老師＋2 組不同裝置走完第 2 版流程（需真人）。
