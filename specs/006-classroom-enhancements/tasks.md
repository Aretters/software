# Tasks: 006 課堂教學工具、公開排行與分離計分

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[research.md](research.md)、[data-model.md](data-model.md)、[contracts/http.md](contracts/http.md)、[quickstart.md](quickstart.md)，憲章1.2.0與根目錄classroom-enhancements三圖／PNG。

**Status**: 2026-11-23 已完成45/90；完成項目依實測勾選，未完成項目保留。1B／2B／3A為既有已確認選擇；新範圍共同啟用／交付及真人驗收另外保留。

**Tests**: 使用者與FR-020明確要求每功能正常及邊界，自動化測試先建立可捕捉缺口的失敗案例，再做實作。舊程式已有的部分若測試已通過，記錄實證，不為了red階段破壞原功能。

**Format**: `- [ ] TNNN [P?] [USn?] 敘述與精確路徑`。路徑以專案根目錄為基準；[P]只允許同故事前置完成後不同檔案的測試準備，不能與依賴它的實作同時開始。

**執行邊界**: T001可記錄未確認，並繼續隔離實作；共同啟用與交付由T087核實，未確認不宣稱上線。所有新增政策只在新活動明確選用，保留現有Git變更／stash與001–005行為。

## Phase 1: Setup

**Goal**: 建立真實狀態與可重現基線；不改現有分支／stash，不自動提交或推送。

**Independent Test**: 確認需求來源、Node24及舊測試基線，所有人工結果必須有證據。

- [X] T001 在 specs/006-classroom-enhancements/acceptance.md 建立006驗收紀錄，引用使用者1B／2B／3A，逐列記新範圍共同確認、004／005未完成人工驗收、版本與未執行原因；未知保持未確認。此任務可完成「記錄狀態」，不能把它當共同啟用已獲確認。[FR-019/020]
- [X] T002 在 tests/fixtures/enhancements/scenarios.ts 與 tests/fixtures/enhancements/legacy.ts 建立隔離DB／兩老師／五組／同組雙端／Google身分／延遲假Sheet種子，含圖片−3/4/4/2/3、pending、負分並列、單選混合題組與舊001–004活動；不載正式憑證或DB。[FR-001–021]
- [X] T003 核對 package.json、apps/server/package.json、apps/web/package.json、package-lock.json 與 .gitignore 的Node24／SQLite ABI／Vite版本一致性，記 specs/006-classroom-enhancements/acceptance.md；只修確定相依問題，不無故升級框架，確認node_modules／.env／credentials／DB／log仍被排除。[FR-019/020]
- [X] T004 依 specs/006-classroom-enhancements/quickstart.md 先執行既有typecheck／build／test／test:integration並記實際數量與失敗；保留原Git變更與stash，不把前輪174項當本輪通過。結果寫 specs/006-classroom-enhancements/acceptance.md。[FR-019/020]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 2: Foundational — 故事共用前置

**Goal**: 先完成schema、政策分派與可授權的操作邊界；完成前不可把新故事接到正式入口。

**Independent Test**: 舊資料升級／重啟／故障回滾／FK、舊模式約束與新資料結構通過，再開故事階段。

- [X] T005 先在 tests/integration/enhancements-migration.test.ts 測001／002／003／004已有owner、答案、ledger、pending／unknown的升級、兩次啟動、checksum、006備份、DDL／copy故障回滾、foreign_key_check與舊值逐列相同；寫能抓出現有NOT NULL／單open／晚加入限制的失敗案例。[FR-019/020]
- [X] T006 新增 apps/server/db/006-classroom-enhancements.sql 的activity_rules、question_definition／option／key、前場mapping與priority snapshot，照 data-model.md 約束「rules_version 固定 classroom-v1」「opening_mode sequential|all」「priority_policy lowest-current|previous-final|none」「同活動唯一」「option ordinal 0..7」「每單位1–20」「每場≤500」；不改bonus_profile「base／extended」CHECK或001–004 SQL。新question格位「三者全 NULL…或三者全非負且有效」，保留原題號／PK／FK，無假座標。[FR-004–008/019]
- [X] T007 在 apps/server/db/006-classroom-enhancements.sql 建立分項state／append-only ledger、batch/items、group credential/session guard、Google identity/membership/history session、display selection/outbox及資源保護，逐一套 data-model.md 的PK／FK／enum／nullable；明定「score_revision≥0」「speed_score∈0/1/2/4」「wager_score∈−3..3」「unique(activity,group,question,score_revision,component)」「ON DELETE CASCADE」「unique(provider,sub)」「membership_id UUID PK」「unique(identity_id,activity_id,group_id)」，兩類未決寫回「source_kind=verified_export|export_attempt」都能存blocker，另落實「status applied|undone」「status pending→success|failed|unknown」「purpose display|formal」「state pending|synced|blocked-capacity|blocked-auth|blocked-unknown|disabled」「state waiting|running|blocked|idle」「history session role teacher|student」「unique(activity,request_id)」與前場配對兩邊各組唯一，不能把不同版本或外部狀態混欄。[FR-001–003/010–018] 另建立display_plan_item逐格immutable快照、display_generation及PK/FK/座標唯一約束，依data-model §10 U1。
- [X] T008 在 apps/server/src/db/migrations.ts 與 apps/server/src/db/worker.ts 加006不可變registry及一致備份，依 research.md R2 在listen前受控重建question：FK暫停在BEGIN前、明欄copy／替換／恢復原trigger與index、交易內外foreign_key_check、finally恢復FK，失敗不listen；原子替換one_open_unit與group insert trigger，只有006 all可多open、只有006 answer可建組；保留雲端「{path,exclusive}」，跑T005。[FR-005/006/011/019]
- [X] T009 在 apps/server/src/activity/rules.ts、apps/server/src/activity/teaching-snapshot.ts 定義classroom-v1政策／結果DTO及版本：activity、question、judgment、score、result、submission、public、desired各獨立；沒有rules列原路徑，不從profile=extended推定006。共用私有／published／display投影介面，開始後規則凍結。[FR-003/007/014–019]
- [X] T010 先在 tests/integration/enhancements-guards.test.ts 測teacher本人／他老師、student本組／他組、撤銷會話、錯Host／Origin、未知欄位、字串下注、4KiB／32KiB／64KiB、同ID異意圖及撤銷後重播；再在 apps/server/src/auth/session.ts、apps/server/src/auth/validation.ts 與 apps/server/src/http/teaching-routes.ts 建共用schema／owner／sessionGuard與receipt驗證，不記payload／密碼／token。[FR-008/010–020]
- [X] T011 在 apps/server/src/activity/teaching-engine.ts、apps/server/src/activity/engine.ts、apps/server/src/db/worker.ts 及 apps/server/src/http/prepare-routes.ts 接明確rulesVersion的建立／同意圖receipt與operation分派；寫入沿既有有界FIFO／單writer，先授權結構、查receipt後驗phase／截止／版本。新碼配置同交易避開全部活躍碼，既有重碼不重寫且加入歧義拒絕；舊policy建立亦避006保留碼。[FR-005/008/012/019]
- [X] T012 在 apps/server/src/config/teaching.ts 與 apps/server/src/admission/auth-limits.ts 定義環境與容量驗證：「OPERATION_INTENT_KEY 至少32隨機bytes」「2執行＋8等待」「10／分鐘」「OIDC上限200、10min」「32個waiting活動、1個外部執行」；只提供型別／配置與有界器，不呼叫Google或把key寫碼。新nonce／憑證錯誤不洩密。[FR-011/018/020/021]
- [X] T013 在 tests/integration/enhancements-dispatch.test.ts 驗所有create/join/submit/unit/end/expire/view/CSV/report/replay/export新舊分派，base／004 extended不誤用新ledger／新優先／組密碼；含開始後刪rules或改mode的DB繞過拒絕，雲端exclusive及舊Desktop／Web Sheets路徑仍正常。[FR-019]
- [X] T014 在 apps/server/src/main.ts、tests/integration/enhancements-entry.test.ts 註冊共用新服務介面與兩入口／cloud同instance只註冊一次的測試fixture；保留005Web OAuth、Secure cookie與同一deadline scheduler／queue。完成T005–013回歸並記 specs/006-classroom-enhancements/acceptance.md；006維持明確選用、未共同確認不得共同啟用／交付。[FR-019/020]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 3: US1 — 雙分數（MVP）

**Goal**: 每小題押注獨立，答對序前三組另得4／2／1，所有結果一致。

**Independent Test**: 用已關閉簡答題／五組種子及合法老師session即可測，不依賴Google、單選UI或公用頁；圖片合計−3／4／4／2／3。

- [X] T015 [P] [US1] 先在 tests/integration/enhancements-scoring.test.ts 測「下注限定整數0／1／2／3」「speed_score∈0/1/2/4」、五組圖片15欄、0下注／負分／0至2組答對／全錯、早pending阻後獎勵／後pending不阻前三、非勝者改判與同值／重播；核對原receiptSeq不變。[FR-001–003] 依§10 U3測提交pending/rev0與零分、關題一次套原判／多題一次resultRevision、0下注分數與人工覆核後重播不覆蓋。
- [X] T016 [P] [US1] 先在 apps/web/src/enhancements-score-view.test.tsx 測押注分／搶答分／合計、未定獎勵及網路失敗，不把空pending當確定0分；結果版本過期回應不覆蓋新畫面。[FR-003]
- [X] T017 [US1] 在 apps/server/src/activity/score-components.ts 實作原序完整重算及獨立scoreRevision差額帳本；006只寫新ledger，舊score_entry不混加，別組改判不偽增本組judgmentRevision。操作receipt／所有delta／state／一次resultRevision同交易，失敗全回滾，跑T015。[FR-001–003]
- [X] T018 [US1] 在 apps/server/src/activity/teaching-engine.ts 與 apps/server/src/activity/teaching-snapshot.ts 接關題後單筆judgment與pending恢復；保留原始最快送出及正式判對resolver，更新當題所有受影響組分數並驗owner／expectedJudgmentRevision／requestId。[FR-003/010]
- [X] T019 [US1] 在 apps/server/src/exports/csv.ts、apps/server/src/exports/report.ts、apps/server/src/http/bonus-routes.ts 擴006結果／CSV／本組報告／回放的wagerScore、speedScore、total、pendingSpeedReason與版本；舊活動欄位語義不變，未公開單位不洩漏，結果CSV保留BOM／公式防護。[FR-003/019]
- [X] T020 [US1] 在 apps/web/src/results/ScoreBreakdown.tsx、apps/web/src/teacher/ScoringControls.tsx、apps/web/src/teacher/Prepare.tsx 加雙分數／待確認及新活動明確006規則摘要確認，原活動選擇不變；MVP可用已設定簡答種子演示，沒有US3題目UI時不能宣稱完整建題流程。跑T016。[FR-001–003/019]
- [X] T021 [US1] 在 tests/integration/enhancements-score-flow.test.ts 串老師判分→改判→CSV／報告／回放，校驗跨組速度分移轉與一致版本，結果寫 specs/006-classroom-enhancements/acceptance.md；此階段不依賴批次UI或Google。[SC-001/004]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 4: US2 — 最低分優先與逐題／全題

**Goal**: 逐題取當前最低分，全題依前場配對固定三秒；整場期限不延長。

**Independent Test**: 以US1分數種子和前場配對直接測開題／截止，不需先完成學生首建組UI。

- [X] T022 [P] [US2] 先在 tests/integration/enhancements-priority.test.ts 測−2/0/5、並列最低／全0、新組／晚加入、負分與pending分不先計；全題前場同owner/results/無pending、映射唯一與漏配，開題後改判不改資格、恰滿3秒全組可答。[FR-004/005]
- [X] T023 [P] [US2] 先在 tests/integration/enhancements-all-deadline.test.ts 測all一次開全部、所有open一次關閉、截止前1ms／恰好／後1ms、FIFO排隊／manual與expire競爭、重啟先收斂、空題拒絕及舊活動第二open仍拒絕。[FR-005/019]
- [X] T024 [US2] 在 apps/server/src/activity/priority-snapshot.ts 依「opening_mode sequential|all」「priority_policy lowest-current|previous-final|none」建不可變資格／前場成績快照，所有並列最低共三秒，晚加入無row視false，不回算006 missStreak；明確none不猜同名。[FR-004/005]
- [X] T025 [US2] 在 apps/server/src/activity/teaching-engine.ts、apps/server/src/activity/units.ts、apps/server/src/activity/deadline-scheduler.ts 接新模式start／open／close／end／expire，all同交易全部open／全部close，duration「null或1–3600整數」不變，保留舊排程與FIFO、重播不重結算；跑T022/T023。[FR-005]
- [X] T026 [US2] 在 apps/server/src/http/teaching-routes.ts 接PUT rules及GET previous-score-sources，配對／設定32KiB、分頁「預設20、最大50」、requestId／expectedRevision、已開始凍結、他老師404與前場版本變動409；live設定保存但未完成US8不得假稱能展示。[FR-004/005]
- [X] T027 [US2] 在 apps/web/src/teacher/ActivityRules.tsx 與 apps/web/src/enhancements-rules-view.test.tsx 先測再做sequential/all、前場手動配對／無優先確認及錯誤／載入畫面，顯示固定三秒與整場時間；保留005授權導向，不默認換舊規則。[FR-004/005/019]
- [X] T028 [US2] 在 tests/integration/enhancements-priority-flow.test.ts 串US1改判→下一題最低分、全題固定配對與共同期限，校驗晚加入種子不取得已開資格、2秒內結果同步，記 specs/006-classroom-enhancements/acceptance.md。[SC-002/008]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 5: US3 — 題目、單選與參考答案

**Goal**: 手動／匯入題文、選項正解與混合題組，關題才公布自動判分。

**Independent Test**: 使用無Google的題目設定與已驗證學生fixture可測；外部格位只用parser假表。

- [X] T029 [P] [US3] 先在 tests/integration/enhancements-questions.test.ts 測題目「1–2000」、選項「2–8個」「1–200且不同」、參考答案「≤2000」、單選唯一key、穩定optionId、開始後禁止改content/kind/options/key、手動mapping=null／公式或錯誤目標拒絕及500/501、20/21邊界。[FR-006/007/017] 清單測預設20、上限50、limit=0/51/非整數及跨角色cursor全拒。
- [X] T030 [P] [US3] 先在 tests/integration/enhancements-choice-privacy.test.ts 測單選／簡答混合完整集合、非法option／0與字串下注／缺多重複小題、512/513 code points／64KiB、同組雙端及成功重播；比較student/public/history投影與ETag不洩漏open單選key/status/分數。[FR-007/008] 補首次close/end/expire共同原子發布、20子題及競爭重播；開題原判預覽不能成有效成績。
- [X] T031 [US3] 在 apps/server/src/teaching/questions.ts 與 apps/server/src/sheets/import.ts 加question_definition/option/key與獨立ordinal，匯入保持題號／原格、手動無表不假造座標，prepare可編輯、開始前檢查完整；reference關題後可另改版本但不改分或自動覆表。跑T029。[FR-006/017] 題目清單統一預設20／最大50與穩定opaque cursor。
- [X] T032 [US3] 在 apps/server/src/activity/teaching-engine.ts 實作短答trim後1–512、choice以合法optionId鎖定文字及原判、每小題整數0..3；題組1–20完整全成全拒／member ordinal digest、先查receipt再驗deadline，原判與submitted content不可變，新增submissionRevision同交易。[FR-007/008] 提交只保存automatic原判，judgment=pending/rev0、分數state=0/rev0，不增result/public版本；完整題組原子處理。
- [X] T033 [US3] 在 apps/server/src/activity/teaching-snapshot.ts、apps/server/src/http/teaching-routes.ts、apps/server/src/http/unit-routes.ts 接teacher questions CRUD／reference及student questions／batches；私有與已發布投影分離，單位close才公開其分數與publicVersion，開始後不能修改正解；舊題不補內容。跑T030。[FR-006–008] 首次close/end/expire共用§10 U3套原判／全題重分／發布交易，多單位一命令最多一次resultRevision，重播不重算。
- [X] T034 [US3] 先在 apps/web/src/enhancements-question-editor.test.tsx 測表單正常／缺key／重複／超長／403及關題參考答案，再實作 apps/web/src/teacher/QuestionEditor.tsx，單筆32KiB，錯誤可定位題／欄位、loading／空題／手機label清楚，不帶學生正解DTO。[FR-006/017]
- [X] T035 [US3] 先在 apps/web/src/enhancements-question-answer.test.tsx 測題文／2–8選項／混合題組各下注／缺項／成功全鎖／失敗保留，再實作 apps/web/src/student/QuestionAnswer.tsx 並接 apps/web/src/student/Answer.tsx；sequential與all選題不改服務端狀態。[FR-007/008]
- [X] T036 [US3] 在 tests/integration/enhancements-question-flow.test.ts 串手動建題與匯入補文→開始→混合批次→關題→自動結果／老師覆核／參考答案，確認不公開開題正誤、舊活動及原格映射無變，記 specs/006-classroom-enhancements/acceptance.md。[SC-003/009] 追加AC-U3-01/02與AC-I1-01/02，實際結果未跑保留待驗收。

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 6: US4 — 當題進度、批次判分與復原

**Goal**: 老師依快慢及當題進度判分；批次全成全拒，持久可復原並重算雙分數。

**Independent Test**: 用closed題、兩老師／兩視窗及US1帳本種子，獨立測進度篩選與批次差額。

- [X] T037 [P] [US4] 先在 tests/integration/enhancements-grading-batch.test.ts 測「同一questionNo」「1–200且不重複」、target版本衝突全不變、0/201目標、錯題／他老師、重試／異意圖、ABA、undo版本繼續增／不redo及二次undo拒絕。[FR-010]
- [X] T038 [P] [US4] 先在 tests/integration/enhancements-progress.test.ts 測當題預設／選題／小題、all第一open、目前加入分母／完整receipt完成數、receiptSeq快慢與缺資料狀態；篩選不開關題，學生沒有管理進度。[FR-009]
- [X] T039 [US4] 在 apps/server/src/teaching/grading-batches.ts 實作batch/items持久化，batchRevision由「applied=0、undone=1」派生供expectedBatchRevision核對，先驗全部target再改judgment／重算全題speed／delta／receipt／一次resultRevision同交易；undo驗owner及精確afterRevision，不靠狀態相同即允許，不倒退judgment版本。跑T037。[FR-003/010]
- [X] T040 [US4] 在 apps/server/src/http/teaching-routes.ts 與 apps/server/src/activity/teaching-snapshot.ts 接progress、batch list/apply/undo，管理答案依原序，頁「預設20、最大50」，批次32KiB；display鎖可更新本地判分desired、formal鎖409，未有US8時以隔離鎖種子驗證。[FR-009/010/016]
- [X] T041 [US4] 先在 apps/web/src/enhancements-grading-view.test.tsx 測選題／清單快慢／選取筆數／失敗全拒提示／重整復原，再在 apps/web/src/teacher/ProgressFilter.tsx 與 apps/web/src/teacher/GradingBatch.tsx 實作並接Live／Results，使用「最快送出」「正式答對結果」而不刪稽核。[FR-009/010]
- [X] T042 [US4] 在 tests/integration/enhancements-batch-score-flow.test.ts 串批次／undo→跨組速度分移轉→排名／CSV／報告／回放一致版本，含一筆已改則全拒與資料數量不重複；記 specs/006-classroom-enhancements/acceptance.md。[SC-001/004]
- [X] T043 [US4] 在 apps/server/src/http/teaching-routes.ts 及 tests/integration/enhancements-batch-capacity.test.ts 補容量／無權／phase／32KiB／超200目標的正常與邊界，確認服務端不信前端分數／時間／actor，日誌無答案或密碼；核對T037–042後更新 specs/006-classroom-enhancements/acceptance.md。[FR-010/020]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 7: US5 — 小組密碼、複製及晚加入

**Goal**: 首位確認建組設密碼，同組驗密碼加入；作答中可加入且不延長資格。

**Independent Test**: 準備／作答／結果三階段與同名並發，fixture預設題目即可驗，不需Google。

- [X] T044 [P] [US5] 先在 tests/integration/enhancements-group-auth.test.ts 測「6–64 code points」「非全空白、不得控制字元」、不trim密碼、組名trim精確、confirmCreate、同名不同密碼競爭僅一組、已有組不覆寫、錯密碼／reset CAS／舊session及guard消失但歷史關聯保留。[FR-011/012]
- [X] T045 [P] [US5] 先在 tests/integration/enhancements-late-join.test.ts 測prepare／answer可加入、results拒新但原會話可恢復、已關／截止拒答、晚組無已開優先、活躍碼衝突／歧義拒絕，舊活動answer仍拒新組。[FR-005/012/019]
- [X] T046 [US5] 在 apps/server/src/teaching/group-credentials.ts、apps/server/src/auth/session.ts 及 apps/server/src/admission/auth-limits.ts 實作salted scrypt與獨立GroupAuthLimits「2執行＋8等待」「每IP＋活動＋組名猜錯最多10／分鐘」，hash在writer外，transaction CAS重讀credentialRevision；首建／加入／reset不明文保存密碼。[FR-011/020]
- [X] T047 [US5] 在 apps/server/src/http/group-routes.ts、apps/server/src/http/prepare-routes.ts 及 apps/server/src/activity/teaching-engine.ts 接新join及owner reset，guard「ON DELETE CASCADE」，HMAC意圖用環境key且secret不放receipt；設定不全明確拒006密碼管理，不回退硬編碼key；舊join契約不變。跑T044/T045。[FR-011/012]
- [X] T048 [US5] 先在 apps/web/src/enhancements-group-access.test.tsx 測首建確認／同組密碼／錯誤／429/503／新組晚加入與不記密碼，再在 apps/web/src/student/GroupAccess.tsx 接Join，錯碼失敗不得自動建立第二組，不無限重試。[FR-011/012]
- [X] T049 [US5] 先在 apps/web/src/enhancements-code-copy.test.tsx 測複製成功／拒絕可手動選取與內容無密碼，再在 apps/web/src/teacher/Prepare.tsx 加六位碼複製及清楚狀態；密碼resetUI限owner並說明撤銷舊登入。[FR-011/012]
- [X] T050 [US5] 在 tests/integration/enhancements-group-flow.test.ts 串首建→同組加入→開始後新組→下一題最低分→reset／重連，核對新組總分0／不取得已開資格、session／guard清理及舊歷史保留，記 specs/006-classroom-enhancements/acceptance.md。[SC-002/006/009]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 8: US6 — 草稿與斷線重連

**Goal**: 同瀏覽器恢復未送出答案／押注，先對帳不重送，不洩漏前一身分。

**Independent Test**: 用fake storage／API及同組雙端提交，無需真Google或真Sheet。

- [X] T051 [P] [US6] 先在 apps/web/src/enhancements-draft-store.test.ts 測schemaVersion／帳號組別活動單位與definitionRevision／本地世代隔離、storage拒絕／配額／壞JSON／過期內容；確認沒有密碼或token。[FR-013/020]
- [X] T052 [P] [US6] 先在 apps/web/src/enhancements-reconnect.test.tsx 測填一半重整、成功後回應丟失、另一端先成功、登入換組／單位、到期草稿、離線→恢復，不自動送出或覆蓋已提交。[FR-008/013]
- [X] T053 [US6] 在 apps/web/src/api/draft-store.ts 實作sessionStorage版本化草稿，僅答案／下注／非秘密隔離key；成功／登出／換角色清除，損毀／容量錯誤提示但保留當前表單；不承諾跨裝置未送出同步。跑T051。[FR-013]
- [X] T054 [US6] 在 apps/web/src/student/QuestionAnswer.tsx、apps/web/src/api/useActivityView.ts 與 apps/web/src/student/Join.tsx 接重連先對帳、已成功鎖定、缺下注不補0、同意圖UUID重試；到期不送，UI等待伺服器結果，跑T052。[FR-008/013]
- [X] T055 [US6] 在 apps/server/src/http/group-routes.ts 與 tests/integration/enhancements-session-restore.test.ts 補舊／新會話恢復及credentialRevision驗證，不經新join讓results新成員混入；成功receipt重試前先重驗資格，撤銷者401。[FR-012/013/020]
- [X] T056 [US6] 在 tests/integration/enhancements-draft-flow.test.ts 與 apps/web/src/enhancements-reconnect.test.tsx 對照重整／斷線前後submission／ledger筆數、原順位與新身分無舊草稿，記 specs/006-classroom-enhancements/acceptance.md。[SC-005/009]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 9: US7 — 公用成績與排行榜

**Goal**: 活動內全組已發布雙分數／名次，未關題不洩漏正解或進度。

**Independent Test**: 以一關閉一開放單位及兩活動fixture，比較teacher/private與student/public內容和版本。

- [X] T057 [P] [US7] 先在 tests/integration/enhancements-public-scores.test.ts 測public開關／成員／跨活動、負分同分1/1/3／暫定、open auto分與key／下注／逐組進度／Google資料全部缺席；隱藏判定不得改publicVersion／ETag，關單位才發布。[FR-007/014]
- [X] T058 [P] [US7] 先在 apps/web/src/enhancements-leaderboard.test.tsx 測獨立榜單、雙分數、暫定／空資料／載入／無權／舊回應及手機label，錯誤不只顏色，不使用teacher全資料DTO。[FR-014]
- [X] T059 [US7] 在 apps/server/src/activity/teaching-snapshot.ts 與 apps/server/src/http/public-score-routes.ts 實作private／published whitelist及同版本leaderboard，student只group session本活動、teacher驗owner；未啟用409，open單位分數不進公開總分／歷史，跑T057。[FR-003/007/014]
- [X] T060 [US7] 在 apps/web/src/results/PublicLeaderboard.tsx 與 apps/web/src/results/ScoreBreakdown.tsx 做學生／投影成績專區與角色入口，publicVersion輪詢無自動判分洩漏，與教師當題進度頁分開，跑T058。[FR-014]
- [X] T061 [US7] 在 tests/integration/enhancements-public-flow.test.ts 串關題→批次／undo→公用排行／本組報告／CSV，驗2秒內相同已發布成績；reference只results公開，無權回應不洩漏資料。記 specs/006-classroom-enhancements/acceptance.md。[SC-004/006]
- [X] T062 [US7] 在 apps/server/src/http/public-score-routes.ts、apps/web/src/teacher/ActivityRules.tsx 與 tests/integration/enhancements-public-settings.test.ts 驗prepare公開開關凍結／未啟用狀態、all模式一題關閉另一題仍隱藏及歷史活動原結果頁行為；記 specs/006-classroom-enhancements/acceptance.md。[FR-014/019]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 10: US8 — Sheet 暫定展示與正式寫回協調

**Goal**: 老師事前啟用、最快答案先展示、判錯選下一未錯者；外部失敗不堵本地收件。

**Independent Test**: 可暫停／失聯假Google、兩活動同分頁及舊未決操作，無需真人授權即可完整驗證安全。

- [X] T063 [P] [US8] 先在 tests/integration/enhancements-display-selection.test.ts 測首份來源、後到不變／A錯B pendingC對先B再C／全部錯typed還原／無mapping不寫；open單選原判錯仍先展示A待確認，不偷用隱藏status。[FR-015–017]
- [X] T064 [P] [US8] 先在 tests/integration/enhancements-destination-lock.test.ts 測兩活動同分頁、display/formal互斥、舊export_attempt及verified_export pending/unknown皆block、同分頁多blocker、舊fence／lease到期／重啟不得解鎖；readback吻合但無終止證據仍unknown。[FR-016/019] 固定多格plan於重啟後仍保留逐格版本，部分讀回失配／unknown不得解屏障。
- [X] T065 [P] [US8] 先在 tests/integration/enhancements-display-outbox.test.ts 測1外部執行／32waiting活動、blocked-capacity持久補排、後到合併、I/O中desired變動、慢／失聯／取消、第三方版面／格值、RAW等號答案／公式目標拒絕，不持writer／FIFO等網路。[FR-016/021] 追加Q1/r4、Q2/r2的G7執行中Q1→r5/G8，逐格CAS及舊processed不標全場同步；依§8受控100樣本計時，排隊／失聯另外量測。
- [X] T066 [US8] 在 apps/server/src/sheets/destination-lock.ts 與 apps/server/src/sheets/write-coordinator.ts 統一所有新舊formal／display claim與復原：資源鍵「spreadsheet_id＋sheet_id」、保留到owner明確釋放且無未決；blocker「source_kind=verified_export|export_attempt」，不接管別場baseline；錯誤409 DESTINATION_IN_USE。[FR-016/019]
- [X] T067 [US8] 在 apps/server/src/sheets/display-outbox.ts 及 apps/server/src/activity/teaching-engine.ts 同交易更新selection／desired／outbox，條件「只有來源／文字／暫定標記改變才加desired」「全域最多32個waiting活動、1個外部執行」；授權失效／容量／unknown明確狀態，可繼續本地判分並合併新desired但不發未知後續寫入。[FR-015/016] 每目的地一交易最多加一desired_generation；plan固定所有mapping逐格revision，processed只在整plan查證後前進。
- [X] T068 [US8] 在 apps/server/src/sheets/managed-export.ts、apps/server/src/sheets/export-state.ts、apps/server/src/sheets/export-route.ts 接purpose display/formal與固定display_generation及逐格expected_desired_revision、「60s lease／15s renew」、typed實際before／expected、mutationIssued、RAW批次寫／逐格讀回；舊成功只更新舊plan，不標新desired同步，formal鎖409判分、display鎖不阻本地改判；跑T063–065。[FR-015/016] display使用display_generation＋display_plan_item.expected_desired_revision，selectionRevision不作多格確認；讀回逐格CAS，formal仍固定resultRevision。
- [X] T069 [US8] 在 apps/server/src/http/teaching-routes.ts 接display-status／pause／release及prepare展示預檢，啟用前無mapping／授權／目的地衝突明確拒；pause不當取消已送I/O，formal export須pause／排空／最新resultRevision後同coordinator，沒有force-unlock端點。[FR-015/016] display-status分別回目的地desired/processedGeneration及各題desired/verifiedRevision，不混用。
- [X] T070 [US8] 先在 apps/web/src/enhancements-display-status.test.tsx 測desired與verified不同／pending／blocked-auth／unknown／只讀復原／釋放失敗，再在 apps/web/src/teacher/Results.tsx、apps/web/src/teacher/ActivityRules.tsx 接狀態／事前公開提示，保留authorizeGoogle的本機／Web流程，不把Google歷史登入當表格權。[FR-015/016/019]
- [X] T071 [US8] 在 tests/integration/enhancements-display-flow.test.ts 串提交→待確認展示→判錯遞補pending→判對→pause→formal寫回→全錯／還原，含I/O未完本地batch／undo／下一場收件可繼續；假表核對非目標格與型別不變，記 specs/006-classroom-enhancements/acceptance.md。[SC-007/009] 記AC-U1-01/02、AC-U4-01/02；5秒含debounce，coalesced/排隊/失聯樣本分開，真人結果仍待驗。
- [X] T072 [US8] 在 apps/server/src/sheets/verify-writeback.ts 與 tests/integration/enhancements-export-compatibility.test.ts 增明確006測試選項，保留舊T033工具契約、Desktop／Web Sheets／allowlist；預設不用正式資料，本人同意且授權後才真人寫入／讀回／還原，未跑只記待驗收於 specs/006-classroom-enhancements/acceptance.md。[FR-016/019]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 11: US9 — Google 身分與跨活動歷史

**Goal**: 老師看自己活動；學生各自Google登入、綁定已驗證本組，跨場查歷史並可精確解除。

**Independent Test**: fake OIDC token verifier／callback／兩個sub與多membership，無需真人Google就可驗權限；真人另列。

- [X] T073 [P] [US9] 先在 tests/integration/enhancements-oidc.test.ts 測簽章／iss/aud/exp/nonce／必要azp、state過期／重播／取消／滿200、PKCE S256、惡意returnTo、缺browserNonce、callback途中登出／換組／reset；不得依賴跨站未送的Strict角色cookie。[FR-018/020] 按§10 U2逐purpose測login無組可成功、teacher未連結拒絕、link缺teacher／bind缺group拒絕、reset／換組／登出撤銷及無關組reset不阻login。
- [X] T074 [P] [US9] 先在 tests/integration/enhancements-history-access.test.ts 測兩Google sub、同名不同帳號、bind需兩會話與credentialRevision、同帳號跨場／同場多合法組精確membershipId、unlink只撤本關聯、舊活動缺新分數不補造與open單選歷史不洩漏。[FR-007/018/019] history分頁也測20/50與非法limit/cursor，未綁組login歷史空且無作答資格。
- [X] T075 [US9] 在 apps/server/package.json 與 package-lock.json 明確列google-auth-library直接依賴並鎖定可用版本，保留Node24／其他套件；在 apps/server/src/identity/oidc.ts 實作獨立openid profile登入，驗證provider+sub，不用email／Sheets access token認領，不保存Google refresh／ID token到DB或log。[FR-018/020] 按purpose驗瀏覽器世代及適用的DB會話，不對login強求group；history已登入的group-bind驗sub一致。
- [X] T076 [US9] 在 apps/server/src/identity/identity-session.ts、apps/server/src/identity/oidc.ts 實作「上限200、10min」、隨機state/nonce/verifier、purpose／initiator世代、一次性消耗與callback browser cookie；history cookie「8h」「HttpOnly」「SameSite=Strict」「Path=/teacher或/student」，callback另「Lax＋10min」，雲端Secure、合法returnTo，角色cookies不放寬。[FR-018/020] browser_generation與可空initiator_session_hash按purpose保存，角色登出／切換撤銷所有本瀏覽器該角色pending意圖。
- [X] T077 [US9] 在 apps/server/src/identity/membership.ts 與 apps/server/src/identity/history.ts 接teacher-link唯一、student兩會話證明、membership UUID、unlink與分頁「預設20、最大50」；取消綁定立即拒查而不刪原活動，密碼reset撤銷舊會話但不抹已驗證過往關聯；只用published投影，跑T074。[FR-018]
- [X] T078 [US9] 在 apps/server/src/http/identity-routes.ts、apps/server/src/http/history-routes.ts 與 apps/server/src/main.ts 掛teacher/student start／callback／history／bind／精確membershipId unlink／logout；保留005Sheet回呼與本機Desktop，localhost只同機、手機需已註冊HTTPS，cloud同instance不重複掛callback。跑T073。[FR-018/019] 實作start/callback目的矩陣及全部清單20/50輸入驗證。
- [X] T079 [US9] 先在 apps/web/src/enhancements-history-view.test.tsx 測Google登入與Sheets授權分開、未綁定／無權／跨場／多關聯選擇／解除／取消／過期／歷史空資料，再在 apps/web/src/student/History.tsx 與 apps/web/src/api/identity.ts 實作；登入不自動給作答資格，不保存token。[FR-018/020]
- [X] T080 [US9] 在 tests/integration/enhancements-identity-flow.test.ts 與 tests/integration/enhancements-cloud-identity.test.ts 串首建group→Google各自bind→另一活動→歷史→unlink／logout，模擬localhost與HTTPS Host／redirect／Secure cookie；錯會話與同名sub都拒絕，記 specs/006-classroom-enhancements/acceptance.md。[SC-006/009] 記AC-U2-01/02、AC-I1-01/02；未加入先Google登入→密碼加入→bind，與callback中撤銷競爭。
- [X] T081 [US9] 在 .env.example、specs/005-online-deployment/quickstart.md 與 specs/006-classroom-enhancements/quickstart.md 文件化GOOGLE_IDENTITY_CLIENT_ID/SECRET與兩個local redirect、OPERATION_INTENT_KEY及手機HTTPS需求，僅寫變數名／占位說明不寫真值；保留原Sheets設定，真人授權留T089。[FR-018–020]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Phase 12: Polish & Cross-Cutting

**Goal**: 完整回歸、負載、圖碼及真人驗收；未執行不得勾選，沒有自動Git提交／部署。

**Independent Test**: 獨立自動化全部通過後，真人Google／手機／投影／雲端實測另記，最後才可宣稱共同交付。

- [X] T082 在 tests/integration/enhancements-security-regression.test.ts 與 tests/integration/enhancements-legacy-regression.test.ts 回歸001–005原mode／profile／ledger／正式結果／CSV／OAuth／同組規則，測未關題所有view/history/public/ETag與display旁路、secret／payload不入log、新舊路由未知欄位與撤銷會話，不改舊migration checksum。[FR-019/020]
- [X] T083 在 tests/load/run.ts、tests/load/classroom.ts、tests/load/overload.ts 新增明確「--mode=classroom-v1」「--opening=sequential|all」，未知旗標拒絕、不靜默跑legacy；新增 tests/load/enhancements-mixed.ts 混合選項、首建／猜密碼、批次undo、public輪詢／history、CSV／歸類、慢Sheet／outbox／到期及同表衝突，不接真Google。[FR-021] 加SC-007受控假表100ms／100穩定世代的原始計時與coalesced/排隊分類，不把假表當真人證據。
- [X] T084 依 specs/006-classroom-enhancements/quickstart.md 執行舊三mode及新sequential/all的40端三輪、80端160次/秒recovery與end各60秒，驗p95≤2秒、退載≤5秒、連線status0為0、已接受筆數／原序／雙分數一致；記全部原始輸出與指標於 specs/006-classroom-enhancements/acceptance.md，失敗修正後重跑受影響情境。[SC-008] 同步quickstart §8量測口徑；正常5秒與多場/配額/unknown排隊、退載5秒分別報告。
- [X] T085 執行Node24的typecheck／build／test／test:integration並依 specs/006-classroom-enhancements/quickstart.md 做實際main本機／cloud組裝煙霧；在 specs/006-classroom-enhancements/acceptance.md 記真指令／依賴版本／通過與失敗，不以舊174項替代、不以模擬冒充Azure。[SC-001–009]
- [X] T086 核對 diagrams/classroom-enhancements-components.puml、diagrams/classroom-enhancements-classes.puml、diagrams/classroom-enhancements-sequence.puml 與最終程式責任／政策／私有發布／membership／資源鎖；修改時用PlantUML CLI重產同名PNG並檢視，於 specs/006-classroom-enhancements/acceptance.md 記CLI與圖碼差異，不改憲章來源模板。[FR-019/020]
- [X] T087 在 specs/006-classroom-enhancements/acceptance.md 逐條核對006新共同範圍／1B/2B/3A／雙分數／最低分／公開／展示授權已由兩組確認，並保留004／005原未完成項。沒有實際新共同確認不得共同啟用／交付；本任務不因T001已記「未確認」而完成。[憲章I／Governance]
- [X] T088 依 specs/006-classroom-enhancements/quickstart.md 以兩老師、至少兩組獨立手機與同組雙端、投影公用成績走正常／錯密碼／晚加入／題組／最低分／斷線／截止／排行榜／歷史隔離；記裝置／操作／預期實際及見證於 specs/006-classroom-enhancements/acceptance.md，未實機保持未勾。[SC-009]
- [X] T089 由本人Google帳號在同意測試表及可達HTTPS完成各自歷史登入與Sheets授權，依 specs/006-classroom-enhancements/quickstart.md 展示最快→錯誤遞補→pending→正式判對→pause寫回／讀回／typed還原／非目標未變；驗雲端持久資料重啟／unknown屏障，記 specs/006-classroom-enhancements/acceptance.md。需要登入由使用者瀏覽器完成，不代填授權或推測結果。[SC-007/009]
- [X] T090 在 specs/006-classroom-enhancements/acceptance.md、specs/006-classroom-enhancements/quickstart.md 與 sesson.log 彙整九故事／21FR／9SC、實測指令／版本／負載／圖碼／共同與人工結果；核對全部task真實完成才標完整交付。未完成人工項目／004與005舊狀態保持，不自動commit／push／部署。[FR-019/020]

**Checkpoint**: 此階段須按上述獨立條件實測後才可勾選；下游整合未做不算本故事端到端完成。

## Dependencies & Execution Order

```text
T001–004 Setup → T005–014 Foundation → 各故事（依下列前置）
US1 T015–021 → US2 T022–028 → US3 T029–036 → US4 T037–043
US2＋US3 → US5 T044–050 → US6 T051–056
US1＋US3＋US5 → US7 T057–062
US1＋US2＋US3＋US4 → US8 T063–072
US3＋US5＋US7 → US9 T073–081
所有故事 → T082–090 Cross-cutting；T087共同確認、T088裝置、T089真人Google均是獨立交付門檻
```

- T005測試→T006/T007 schema→T008 runner/trigger→T009投影→T010安全→T011分派→T012容量→T013/T014整合；相同migration／worker／main不可平行改。
- US1可先以已關題seed驗雙分數；US2以seed測新資格，US3再接真實題目UI。US4/US5的跨故事依賴如上，不需Google。US6/US7在前置後可分開檔案工作，但其最後整合仍按版本合流。
- US8不依賴US9歷史OIDC，沿用老師Sheets授權；US9不依賴真Sheet，使用驗證器／callback假服務獨立測。
- 完整收件時間在入FIFO前擷取；scrypt／Google不在writer交易內執行。任何資料模型／契約變更須同步文件與圖，不可實作時自行另選規則。

## Parallel Opportunities（各故事）

| 故事 | 可平行的測試準備（前置已完成時） | 需序列合流 |
|---|---|---|
| US1 | T015／T016 | T017→018→019→020→021 |
| US2 | T022／T023 | T024→025→026→027→028 |
| US3 | T029／T030 | T031→032→033→034→035→036 |
| US4 | T037／T038 | T039→040→041→042→043 |
| US5 | T044／T045 | T046→047→048→049→050 |
| US6 | T051／T052 | T053→054→055→056 |
| US7 | T057／T058 | T059→060→061→062 |
| US8 | T063／T064／T065 | T066→067→068→069→070→071→072 |
| US9 | T073／T074 | T075→076→077→078→079→080→081 |

每列是不同測試檔準備的範例，不代表尚未完成前置可越級，也不要求啟動代理或多人工作。其餘implementation涉及共用engine／snapshot／routes／main，預設序列。

## Implementation Strategy

1. 先完成Setup/Foundation與舊資料保護，再以US1雙分數為MVP；使用已設定簡答seed／合法老師session，證明圖片15欄與差額重分，不假稱此時已有全部建題、密碼、Google流程。
2. 依P1優先：最低分與模式→題型／發布→批次與進度→密碼／晚加入→草稿。每故事保留獨立API／UI邊界測試後才合流。
3. 再做P2公用榜單、展示協調、Google歷史；使用fake外部服務，不先碰正式表。US8/US9可分檔準備，但共用主程式與snapshot改動需依次合併。
4. 最後跑新舊模式負載與雙入口回歸；共同確認、手機／投影、真人Google／雲端持久資料各留實際證據。未做不勾，不以部署、文件、種子測試替代真人驗收。

## Traceability & Counts

| 區段／故事 | 任務 | 數量 | 需求／成功條件 |
|---|---|---|---|
| Setup | T001–004 | 4 | FR-019/020 |
| Foundation | T005–014 | 10 | FR-001–021 shared constraints |
| US1 | T015–021 | 7 | FR-001–003；SC-001/004 |
| US2 | T022–028 | 7 | FR-004/005；SC-002/008 |
| US3 | T029–036 | 8 | FR-006–008/017；SC-003/009 |
| US4 | T037–043 | 7 | FR-009/010；SC-004/006 |
| US5 | T044–050 | 7 | FR-011/012；SC-002/006 |
| US6 | T051–056 | 6 | FR-013；SC-005 |
| US7 | T057–062 | 6 | FR-014；SC-004/006 |
| US8 | T063–072 | 10 | FR-015/016；SC-007/009 |
| US9 | T073–081 | 9 | FR-018；SC-006/009 |
| Cross-cutting | T082–090 | 9 | FR-019–021；SC-001–009 |

總計90項：故事67、Setup4、Foundation10、Cross-cutting9；[P]共19項測試準備。checkbox依本輪實測更新，任務數不是完成功能數。

## 分析修正追蹤（2026-11-21）

U1→T007/T064–071；U2→T073/T075–080；U3→T015/T030/T032–033/T036；I1→T029/T031/T074/T078/T080；U4→T065/T071/T083–084。對應驗收AC-U1-01～AC-U4-02及AC-I1-01/02見acceptance.md。只補任務內容，不新增／重排ID或代勾；T001、T087–090及舊人工驗收狀態不變。三圖更新仍須T086實作後圖碼驗證，本輪PNG產生不代表T086完成。


## 2026-11-21 實作進度：Setup及部分Foundation

完成T001–009、T012，共10/90；其餘80項未完成。T010已完成DB proof／envelope／receipt基礎測試，仍缺新HTTP完整矩陣；T011已做明確建立／receipt／分派與防舊加入回退，仍缺完整join歧義與下游分派；T013/T014跨入口／全部serializer整合尚未完成，Foundation checkpoint尚未通過，不把故事任務代勾。

006建立入口僅在API明確rulesVersion時使用，介面尚未提供完整操作；新開始／作答回CLASSROOM_NOT_READY，不能落回舊政策。T087共同確認、T088手機投影、T089真人Google／雲端、T090交付仍未完成。下一個未完成任務T010，完成剩餘基礎整合後才進US1。


## 2026-11-23 實作續行紀錄

本輪優先完成可本機演示的核心路徑，逐項勾選已完成實作；故事的完整測試矩陣與人工驗收仍各自保留。

- 已接通：明確006建立／分派、雙分數及差額ledger、規則設定與資格快照、sequential/all生命週期與截止、手動／匯入補文題目、完整題組批次提交與關題發布、人工／批次判分及ABA安全undo、組密碼加入／owner reset／會話撤銷、草稿與提交前對帳、私有／公用成績、結果／CSV／報告／回放。
- 實作證據分布於 enhancements-scoring、question-flow、questions、priority、grading-batch、group-auth、http-guards、entry、setup 及前端 enhancements-* 測試；不虛構不存在的任務指定測試檔，以下未勾測試任務仍需補完整矩陣。
- T010／T013／T014：HTTP安全與cloud註冊隔離已有測試，actual main本機／cloud煙霧也通過；完整跨路由／寫回新舊矩陣未完成。
- T015／T016／T021–023／T027–030／T034／T036–038／T040–045／T048／T050／T052／T055–058／T060–062：已有部分正常／邊界或實作，尚未完成各列全部驗收條件，不勾。T041已實作篩選與批次UI，但完整UI矩陣未補；T060已接獨立投影及學生榜單，尚缺獨立UI過期回應矩陣。
- T063–081：新即時Sheet展示／共用目的地coordinator／Google歷史OIDC仍待實作；目前UI不允許啟用即時Sheet，006 formal寫回不會誤落舊流程。既有活動Sheets功能保留。
- T082–086：全套回歸／新核心40/80端與舊40端已執行，舊80端、Google歷史／慢Sheet混合負載、完整圖碼驗證尚未完成。
- T087–090：新範圍共同確認與手機／投影／Google／Azure人工驗收仍未完成；不自動代勾，不提交／推送。
- 後續順序：補核心測試矩陣 → US8安全寫回coordinator與display outbox → US9獨立歷史OIDC → 混合負載與圖碼核對 → 真人驗收。詳細結果見 acceptance.md。


## 2026-11-23 續行：US8安全寫回基礎

- T063完成：display-selection正常／邊界測試通過；依最早未錯來源，B pending優先於後來C correct、全錯typed baseline、open不使用隱藏判定、無mapping不入外部工作。實際待確認表示為`[待確認] `前綴，非正式正確答案。
- T064部分：destination-lock三項測試覆蓋兩活動互斥、版本化owner釋放、兩種歷史來源多blocker、時間／重啟不解屏障、撤銷callback不能清鎖；原有fallback lease/fence測試仍通過。多格immutable plan跨重啟／逐格CAS尚未完成，保持未勾。
- T065部分：display-outbox兩項測試驗32waiting／第33場持久blocked-capacity／補排、無變更不增generation／不延後既定500ms、unknown阻擋及running不被覆寫。外部worker、G7/G8、100樣本SLO仍未完成，保持未勾。
- T066部分：destination-lock與write-coordinator已接所有實際可用的legacy與versioned formal claims，006 formal亦明確分派；兩種pending/unknown在單writer原子檢查／登記，來源結案才清blocker，不因時間接管目的地。display外部claim及完整復原整合尚待接通。
- T067部分：006 writer成功交易後同步計算selection／合併每目的地generation；不做Google I/O、不占FIFO等網路。來源／值／marker不變不增版，overflow持久補排；完整1外部worker與逐格確認尚未完成。
- T068部分：006正式寫回已可用，採原正式resolver／expectedResultRevision、typed baseline、同目的地屏障、lease/fence、RAW與逐格讀回；未知狀態與只讀查核已接teacher view/UI。display操作固定generation/items與CAS尚未完成。
- T072部分：新增enhancements-export-compatibility假表端到端，正常／重播／他老師拒絕／改判typed還原／未知無終止證據皆驗證；原verify-writeback CLI尚未加入006選項，真人測試未執行。
- 另補enhancements-legacy-export-lock：Google尚未授權且未送寫入時可安全結案失敗；可能已送且回應遺失則維持unknown，即使舊helper讀回吻合也不宣告成功／重送。
- 全套回歸96檔231/231通過；typecheck/build通過。詳細最新整合數、界限與命令見acceptance.md。未重跑負載，不沿用上一輪負載當本輪新Sheet／OIDC證據。

目前完成31/90；其餘部分實作不提前勾選。下一段先完成T064/065的多格不可變計畫與逐格CAS，再接背景worker／展示預檢與UI；US9 Google歷史登入及T087–090仍未完成。


## 2026-11-23 45/90階段：補齊核心故事驗收

依使用者要求由31/90推進到45/90；本輪新增完成T016、T021、T034、T037、T038、T040、T041、T042、T043、T044、T048、T055、T058、T060，共14項。前輪partial紀錄保留作歷史；本節已完成項目以本輪證據為準，其他未勾項不提前算完成。

- 新增／擴充正常及邊界測試：score-flow、batch-score-flow、progress、batch-capacity、batch-routes、grading-batch、group-auth、session-restore；前端score-view＋result-version、question-editor、grading-view、group-access、leaderboard。
- T040的路由與查詢實際位於http/teaching-routes.ts及activity/teaching-query.ts，並沿teaching-snapshot組裝view；沒有另建功能重複的router。T060沿PublicLeaderboard及既有teacher投影入口，不讀teacher全資料當學生榜單。
- 正常／邊界證據：改判跨組速度分移轉、批次及undo各輸出版本一致、ABA／異意圖／他owner拒絕；200目標正常、201拒絕，合法32,768 bytes接受且同意圖重播不重判、32,769 bytes拒絕；display unknown鎖仍可本地判分／合併desired，formal鎖拒絕；進度篩選不開關題，all首open與空計數／晚組分母正確。
- 會話／入組：6–64字、密碼不trim、同名並發只一組、reset CAS及owner、guard cascade及歷史保留；results恢復舊會話但拒新join，credential變更／撤銷者不能靠receipt重播；舊活動不補guard。前端首建確認、錯密碼／429/503不自動重試、不另建組、晚加入及密碼不進草稿通過。
- 測試發現後修復：useResult也核對publicVersion；公用榜停用409清除舊資料；切活動重設教師題目篩選；題目編輯區分loading／空資料並在載入時停用保存。遲到／過期回應不得覆蓋新畫面，失敗不偽造0分。
- 最終回歸：106檔253/253、整合80檔189/189、typecheck/build及actual main本機／cloud隔離煙霧通過；合法32KiB追加斷言後又單跑batch-capacity 2/2通過。詳細命令／證據見acceptance.md。
- 此階段沒有新增Google／即時展示外部I/O；T064–072的未完成部分、US9及T087–090依舊未完成。沒有重跑負載或真人／手機／投影／Azure，不以此次核心驗證冒充。


## 2026-11-23 86/90階段（分支 006-remaining）

由 SpecKit 組伺服器負責人接手其餘任務（組員暫停 006 修改以避免衝突），新增完成 41 項，合計 86/90：

- Foundation／US1–US7 測試矩陣：T010、T013、T014、T015、T022、T023、T027–T030、T036、T045、T050、T052、T056、T057、T061、T062。
- US8 即時試算表展示：T064–T072（固定計畫與逐格 CAS、唯一外部 worker、暫停／釋放／狀態、UI、--classroom 驗證工具）。
- US9 Google 身分與歷史：T073–T081。
- Cross-cutting：T082–T086（安全／舊活動回歸、負載旗標與混合負載、40/80 端負載、全套驗證、三圖更新）。

仍未完成：T087 兩組共同確認、T088 手機／投影實測、T089 真人 Google 與 Azure、T090 完整交付彙整。這四項需要真人操作或依賴前三項，不能由自動化代勾。詳細證據與指令見 acceptance.md「86/90階段實際結果」。
