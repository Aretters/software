# Tasks — 信心下注、優先作答與本組總分

**Input** [規格](spec.md)、[計畫](plan.md)、[研究](research.md)、[資料模型](data-model.md)、[契約](contracts/http.md)、[驗收指南](quickstart.md)與根目錄 diagrams/scoring-priority 三張圖。

**Tests** 憲章與 FR-010 要求正常及邊界自動化案例。每個故事先寫測試並確認能捕捉缺漏，再實作。
**Organization** A 負責資料、交易與 HTTP，B 負責介面與同步，兩人共同驗收。所有路徑相對專案根目錄。[P] 可於所屬批次前置完成後與不同檔案工作並行。
**Status** 程式、自動化及負載完成，28/29 任務完成；T028 新功能實機/投影/真實寫回未執行，保留待驗收。既有 001/003 任務狀態不代改。

## Phase 1: Setup

- [X] T001 共同：先在 `specs/002-scoring-priority/quickstart.md` 引用核心 F-01～F-15 的雙組交叉驗收結果，記錄雙方 E-02／E-04 範圍、公式與驗收規則確認。缺少證據時保留本項未完成，新增功能實作暫停於此。通過後在 `tests/fixtures/scoring/legacy.ts` 建立原 001 schema 與歷史資料，供升級核對。[FR-010]
- [X] T002 B：在 `apps/web/src/api/scoring-fixtures.ts` 建立新模式等待開題、可答、優先等待、待判定、負分、改判與 legacy 視圖範例，依 HTTP 契約對齊欄位；使用合成資料。

## Phase 2: Foundational

- [X] T003 A：先在 `tests/integration/scoring-migration.test.ts` 驗證既有資料升級、重啟兩次不重跑、migration 中途失敗回滾、資料完整與明確欄名 INSERT；舊活動與舊提交不得生成虛構分數。
- [X] T004 A：依 T003 在 `apps/server/db/002-scoring-priority.sql` 一次完成 Activity.mode、Submission.wager、QuestionRound、PriorityState、RoundEligibility、Judgment、ScoreEntry、OperationReceipt 及 GroupScore 全部欄位、外鍵與約束，再於 `apps/server/src/db/worker.ts` 原子執行並記錄版本。逐字落實 `specs/002-scoring-priority/data-model.md` 的限制：「mode，僅 legacy 或 scoring-priority」、「wager，可為 NULL（只限 legacy），新模式必須是整數 0、1、2、3」、「ordinal 在活動唯一，活動最多一個 open 回合」、「revision（非負整數，初始 0，pending→open 與 open→closed 各加 1，同狀態重試不增加）」、「missStreak 非負整數」、「activityId＋questionNo＋groupId 唯一」、「status 為 pending／correct／incorrect，revision 非負整數」、「判定識別＋revision 唯一，delta 為整數」、「追加後唯讀」、「空集合為 0，負數合法」、「activityId＋requestId 唯一」。完整升級及 T003 通過後固定版本 002，後續 schema 變更另增版本。
- [X] T005 A：在 `apps/server/src/activity/operations.ts` 使用 T004 已建的 OperationReceipt，落實「相同 ID 不同要求拒絕」，要求摘要、原始回應和變更在同交易保存。開關題使用 QuestionRound.revision，判定使用 Judgment.revision，先去重再比版本。在 `tests/integration/operation-replay.test.ts` 測重播、不同意圖碰撞、並行及失敗回滾。
- [X] T006 A：在 `apps/server/src/activity/rounds.ts`、`apps/server/src/activity/prepare.ts`、`apps/server/src/activity/receive.ts` 建立共用逐題生命週期；新活動明確指定 scoring-priority，開始後依原表序建立 pending 回合並等待開題，老師才能依序開關。每個子題獨立回合，重播不重開；legacy 原流程保留。同時在 `apps/server/src/activity/end.ts` 實作結束活動時原子關閉目前回合，使 US1 即可於結束後判分；已關回合不得重開。預留 T022 的優先資格邏輯，US3 於同一結束交易補入優先紀錄結算。
- [X] T007 A：在 `apps/server/src/http/round-routes.ts`、`apps/server/src/main.ts` 掛載開關題，驗證 questionNo、唯一 requestId、expectedRevision 與老師會話，並與開始、送答、結束共用現有 FIFO 老師保留槽；在 `tests/integration/round-lifecycle.test.ts` 驗證越權、順序錯誤、重放及同時操作衝突，並驗證活動結束同時關題、結束後拒收與可判已收答案。

## Phase 3: User Story 1 — 信心下注與老師判定 (P1)

**Goal** 各組鎖定 0 至 3 分下注，老師關題後判分與改判。
**Independent Test** 以兩組與 closed 回合種子資料驗證 +3、-2、未判定 0、改判差額 -6、重播及並行衝突，不依賴優先倒數。

- [X] T008 [P] [US1] A：在 `tests/integration/wager-judgment.test.ts` 先驗證整數 0／1／2／3、拒絕空白／字串／小數／-1／4、同組雙端只鎖第一筆、關題前及學生判分拒絕、所有組可判、允許負分、活動結束仍可判；加入改判 ±6、0 分改判、同判重送 10 次、過期版本及重播舊 requestId 不逆轉新判定。[FR-001] [FR-002] [FR-003]
- [X] T009 [P] [US1] B：在 `apps/web/src/wager-judgment.test.tsx` 先驗證老師基本開題／關題、過期版本、整頁重整恢復，以及下注選擇、缺選提示、已送出鎖定、待判定與老師改判差額、版本衝突提示及 legacy 畫面。[FR-001] [FR-002]
- [X] T010 [US1] A：先在 `tests/integration/session-recovery.test.ts` 寫有效／過期會話、學生恢復綁定組別、老師活動 ID 存在性及跨角色拒絕。再於 `apps/server/src/http/session-routes.ts`、`apps/server/src/main.ts` 接 GET teacher/session 與 student/session，回 mode 及可恢復活動識別。於 `apps/server/src/activity/views.ts`、`apps/server/src/http/view-routes.ts` 提供 US1 所需回合 revision、題目開關狀態、老師各組下注及判定版本，確保 US1 可由畫面操作。學生只取得公共回合及本組提交；完整總分留 T018。[FR-002] [FR-009]
- [X] T011 [US1] A：在 `apps/server/src/activity/scoring.ts` 以單一 writer 交易去重 requestId、檢查 expectedRevision、判定與追加差額。pending=0、correct=+wager、incorrect=-wager，無基本分；相同狀態無變更，0 分改判仍有版本與紀錄，錯誤不部分更新。[FR-002] [FR-003]
- [X] T012 [US1] A：在 `apps/server/src/http/live-routes.ts`、`apps/server/src/activity/receive.ts` 同交易鎖定答案與 wager；只接受活動中 open 題，入列前記錄完整要求到達時刻，拒絕未知欄位。legacy 兩欄提交保留，新模式缺下注拒絕。[FR-001]
- [X] T013 [US1] A：在 `apps/server/src/http/scoring-routes.ts`、`apps/server/src/main.ts` 掛載老師 PUT judgments，驗證組別、題號、狀態、requestId 與版本，回 totalScore、delta、revision；走老師 FIFO，錯誤 400／403／404／409／429／503 使用可採取行動訊息。[FR-002] [FR-003]
- [X] T014 [US1] B：依 T009 在 `apps/web/src/student/Answer.tsx` 加入 0／1／2／3 明確選擇及鎖定，在 `apps/web/src/teacher/Prepare.tsx`、`apps/web/src/teacher/Live.tsx`、`apps/web/src/teacher/Results.tsx` 實作基本開題／關題按鈕、關題後判正誤及改判差額。在 `apps/web/src/api/request.ts` 支援 PUT；重試沿用 requestId，新意圖用新 ID，衝突載入新 revision。老師角色頁初始化以 session 與 URL 活動 ID 恢復，過期回登入。US1 不依賴 T025 即可展示。[FR-001] [FR-002] [FR-007]
- [X] T015 [US1] 共同：在 `tests/integration/wager-flow.test.ts` 串接開始、開題、下注、關題、判分、結束後改判；另以仍有 open 題的活動直接結束，驗證該題已關且可判分；執行 T008、T009 並記錄實際結果於 `specs/002-scoring-priority/quickstart.md`。[SC-001]

## Phase 4: User Story 2 — 查看本組總分 (P1)

**Goal** 等待、作答及結果顯示同一個本組總分，老師可查全部組別。
**Independent Test** 以已結算資料驗證同組兩端 2 秒內同步，另組判分不改本組資料或 ETag。

- [X] T016 [P] [US2] A：在 `tests/integration/score-privacy.test.ts` 先寫空總分 0、負分、ledger 重算、同組雙端一致、他組判分不改 ETag、偽造組別拒絕，以及讀取快照不混用不同判定版本。[FR-003] [FR-004] [FR-005]
- [X] T017 [P] [US2] B：在 `apps/web/src/score-view.test.tsx` 先測等待／作答／結果總分、待判定不預扣、改判更新、負分格式及輪詢失敗後恢復。[FR-004]
- [X] T018 [US2] A：在 `apps/server/src/activity/views.ts`、`apps/server/src/http/view-routes.ts` 使用一致讀取交易形成角色快照，落實 GroupScore「空集合為 0，負數合法」；先按學生會話過濾本組下注、判定、分數及紀錄，老師取得各組。ETag 排除時鐘及他組更新。[FR-004] [FR-005]
- [X] T019 [US2] B：在 `apps/web/src/api/useActivityView.ts`、`apps/web/src/student/Join.tsx`、`apps/web/src/student/Answer.tsx`、`apps/web/src/student/Results.tsx` 及 `apps/web/src/teacher/Live.tsx` 接本組總分與結算紀錄。學生角色頁初始化先 GET student/session，恢復活動、組別後輪詢，不重新建組；過期回加入頁。沿用 500ms 退避，pending 不預加扣。在 `apps/web/src/score-view.test.tsx` 補整頁重整和網路重連分開驗證。[FR-004] [FR-009]
- [X] T020 [US2] 共同：在 `tests/integration/score-sync.test.ts` 驗證兩組三端、三次判分各 2 秒內同步，以及網路重連、學生整頁重整和老師 URL 活動恢復的新快照；執行 T016、T017，將實際時間與隔離結果寫入 `specs/002-scoring-priority/quickstart.md`。[SC-002] [SC-004]

## Phase 5: User Story 3 — 連續未搶到者優先作答 (P1)

**Goal** 每子題累計三次未搶到，下一題多組共用 3 秒優先窗口，期滿全班可答。
**Independent Test** 以 streak=2、3 種子與注入時鐘測截止前後、資格消耗、回合重放與結束。

- [X] T021 [US3] A：在 `tests/integration/priority-round.test.ts` 先寫 streak 2／3、多組優先、優先期他組拒絕、無優先組立即全開、全題未答各組加一、未使用仍消耗、搶到但答錯歸零與改判不改資格；以注入時鐘測開題前、截止前 1ms／恰好／後 1ms、已入列等待、重播、重啟及期中結束。[FR-006] [FR-007] [FR-008] [FR-009]
- [X] T022 [US3] A：使用 T004 已建的 PriorityState 和 RoundEligibility，在 `apps/server/src/activity/rounds.ts` 原子建立資格快照、開題消耗及依本題最小 receiptSeq 關題更新一次 streak。落實「開始時 0，開題消耗時歸零」、「開題後固定；學生只讀自己的資格」。無人作答各組加一，改判不改優先紀錄，不更動凍結 group；使用既有 revision 及操作重播防止重算。[FR-006]
- [X] T023 [US3] A：在 `apps/server/src/activity/receive.ts`、`apps/server/src/activity/end.ts` 驗證到達時刻在 open 回合及優先期資格；整合 epoch 持久期限與運行時單調時鐘，注入 clock 供測試。截止恰好全開，沿用 T006 的結束關題交易，於同交易補入一次性的 streak 結算，再關活動；保留 legacy 行為。[FR-007] [FR-008] [F-06] [F-14]
- [X] T024 [US3] A：在 `apps/server/src/activity/views.ts`、`apps/server/src/http/view-routes.ts` 加入公共回合狀態及學生自己的 eligible，老師可看完整資格。X-Server-Time 含 304 回應，serverNow 不放入 ETag，重連沿用持久截止與資格。[FR-009] [FR-005]
- [X] T025 [US3] B：先在 `apps/web/src/priority-view.test.tsx` 測優先等待、倒數、期滿、重整與重連保持同一期限、關題及 legacy，再於 `apps/web/src/api/useActivityView.ts`、`apps/web/src/student/Answer.tsx`、`apps/web/src/teacher/Live.tsx` 接伺服器校時與本組資格。沿用 US1 已完成的開關題介面，在 `apps/web/src/teacher/Prepare.tsx` 補優先提示，保留總分與判分控制，禁止學生操作其他題。[FR-007] [FR-009]
- [X] T026 [US3] 共同：在 `tests/integration/priority-flow.test.ts` 用四個子題驗證連續紀錄、優先共享、下注結算及老師結束，執行 T021、T025，將結果寫入 `specs/002-scoring-priority/quickstart.md`。[SC-003]

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T027 A：更新 `tests/load/classroom.ts`、`tests/load/overload.ts`、`tests/load/run.ts`，保留 legacy 回歸並新增逐題下注模式。40 端三輪各 10 受理／30 重送、p95 ≤2 秒；80+ 端兩輪各 60 秒，混非法下注、優先期拒絕及判分，驗證無重算、順位完整、老師可關題／判分／結束、退載 5 秒內恢復；只使用本機自建服務及 Sheets 替身。[SC-005]
- [X] T028 B：在 `specs/002-scoring-priority/quickstart.md` 記錄新增功能的同機及兩支手機開題／下注／總分／優先期驗收、投影演練，以及指定授權測試表的原格寫回與還原。引用已通過 T001 的核心共同驗收和選做確認；本任務僅補新增功能整合證據，未執行者明列原因。[SC-006] [F-09]
- [X] T029 共同：在 `specs/002-scoring-priority/quickstart.md` 記錄 typecheck、build、test、test:integration、兩個負載指令及結果；逐一比對 `diagrams/scoring-priority-components.puml`、`diagrams/scoring-priority-classes.puml`、`diagrams/scoring-priority-sequence.puml` 與程式、更新 PNG，追溯 FR-001～FR-010 及 SC-001～SC-006，未驗收項目保留未完成。[FR-010]

## Dependencies & Execution Order

```text
T001 核心驗收與雙組確認通過 → T002 → T003～T007 Foundation
  → US1 T008～T015 → US2 T016～T020 → US3 T021～T026
  → T027 + T028 → T029
```

T001 通過前只可整理既有證據，不開始新功能程式實作。T002 待 T001；T003 待 T001／T002；T004 待 T003；T005 待 T004；T006 待 T005；T007 待 T006。所有故事待 Foundation。US1 測試 T008／T009 可並行，A 做 T010→T011→T012→T013，B 在 T009 後按契約先做 T014，待 T007／T010／T013 合流驗證，最後 T015 合流。US2 T016／T017 可並行，T018 與 T019 先後合流於 T020。US3 T021→T022→T023→T024→T025→T026，因共用檔案採順序整合。T027、T028 在三故事完成後分別執行，最後 T029。

## Parallel Examples

- US1 — A 編寫 `tests/integration/wager-judgment.test.ts`，B 同時編寫 `apps/web/src/wager-judgment.test.tsx`。A 完成服務期間，B 可依固定契約完成下注與判分介面。
- US2 — A 寫 `tests/integration/score-privacy.test.ts`，B 同時寫 `apps/web/src/score-view.test.tsx`。B 先用 T002 範例作介面，再接 T018。
- US3 — A 寫 T021 伺服器邊界案例時，B 可先在自己的 T025 中編寫 `apps/web/src/priority-view.test.tsx`；完整 T025 待 T024 後完成，不與總分介面同檔修改並行。

## Implementation Strategy

先通過 T001，再一次完成完整 schema 升級和回合基礎，再以 US1 的開題、下注、關題和判分作第一個可演示增量。US2 加上學生總分，US3 完成優先機會。逐個故事以種子資料獨立驗證，再合流走新活動全流程。每個故事先測試後實作，完成才勾選。實作不更動 001 歷史任務的完成標記。


## 本輪執行結果（2026-11-19）

T001 的核心及共同規則確認依使用者本輪明確回報記錄。T004 沿用 003 已發布的逐檔 checksum registry，不另設 schema_version；T010 擴充既有 teacher/session 而非重複路由。完整結果與圖碼對照見 acceptance.md。75 項自動化、typecheck/build、新舊模式正常及過載測試通過。T028 新功能實體手機、投影及真實 Sheets 授權寫回需另作，沒有代勾或自動推送 GitHub。
