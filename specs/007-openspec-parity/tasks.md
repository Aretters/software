# Tasks — 007 與 OpenSpec 組功能一致（第一階段）

**Input** [規格](spec.md)、[計畫](plan.md)、[資料模型](data-model.md)、[HTTP 契約](contracts/http.md)、`diagrams/openspec-parity-*` 三圖及 PNG。
**Tests** 每項功能至少一個正常與一個邊界案例；全套既有測試須持續通過。
**Revision 2026-11-25** 憲章2.0.0／FR-018～024新增建立政策，T031～044當時待實作（規劃紀錄；目前 46/47 完成，見末節「本輪最終狀態」）。原T003/T028等完成標記只代表原階段，不涵蓋這次修訂；T029真人與共同確認維持未完成。實際Git分支為main。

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
- [X] T025 [US6] 前端確認視窗（取消為預設焦點、Escape 取消、需輸入活動名稱；US10 起改為按「確認刪除」，不需輸入名稱）。
- [X] T026 [US6] 測試 `parity-classroom-tools.test.ts`：各階段刪除、待查核拒絕、他人拒絕、前場引用清除。

## Phase 8 — US7 其他（P3）與收尾

- [X] T027 [US7] 老師進度表開題後秒數；第 2 版學生於關題後看到參考答案。
- [X] T028 全套測試、typecheck、build；核對三圖與程式一致並更新 acceptance.md。
- [X] T030 跟進 OpenSpec 組 f336010：第 2 版題組試算表候選改為整份提交遞補（display-outbox.ts）與對照測試。
- [X] T048 [US9] 學生結果頁每題得主與狀態（teaching-snapshot、student/Results）；結束後完整排行（teaching-query、Join）。
- [X] T049 [US9] 試算表允許清單改為選用（sheets/client.ts）。
- [X] T050 [US9] 第 2 版速度分暫定排名（score-components calculateScores rankCurrentCorrect）；憲章 2.1.0。
- [X] T051 [US9] 逐題開始即開第一題；新活動預設全題同時開放（teaching-lifecycle、create-policy）。
- [X] T052 [US9] 前場來源同課程／同老師獨立活動、允許待批、開始時取已公布總分（teaching-query、policy、teaching-lifecycle）。
- [X] T053 [US9] 快速建題與題文留空（questions.ts question-bulk、QuestionEditor）。
- [X] T054 [US9] 匯入「答案」表頭、{{Q:題號}} 標記與預覽（sheets/import.ts、import-route、Prepare）。
- [X] T055 [US9] 聊天上限 500（遷移 009、chat.ts、Chat.tsx）。
- [X] T056 [US9] 測試 `tests/integration/parity-review.test.ts`（7 項）與既有測試依新預設更新；全套通過。
- [X] T057 [US10] 刪除活動／課程改確認視窗（ConfirmDialog、DeleteActivity、Courses；activity-delete、courses、路由要求 confirmed）。
- [X] T058 [US10] 每場最多 100 題（questions、units、teaching-lifecycle、匯入、Prepare；遷移 010 觸發器）。
- [X] T059 [US10] 批次批改上限 1000 筆、請求上限 128 KiB（grading-batches、teaching-routes）。
- [X] T060 [US10] 教學帳號以學生身分看不到課程排行榜（courses.ts course-detail、Courses）。
- [X] T061 [US10] 測試更新與新增（course-accounts、batch-capacity、enhancements-questions、parity-classroom-tools、new-activity-flow、migration、parity-view、courses-view）；全套通過。
- [X] T062 [US11] 開始活動時對匯入學習單的第 2 版活動自動啟用關題後寫回並保留分頁（teaching-lifecycle、destination-lock reserveDestinationNow）；規則 API 忽略同步欄位（policy）。
- [X] T063 [US11] 第 2 版自動寫回活動拒絕手動正式寫回 AUTO_SYNC（export-route）；前端移除同步選單、結果頁改說明（ActivityRules、Results）。
- [X] T064 [US11] 服務帳戶：金鑰解析、JWT 簽章取權杖與快取（service-account.ts）、GoogleSheets 依需要取權杖與分頁標題；main 接線、/teacher/google/status。
- [X] T065 [US11] 分享規則：連結編輯（Drive 權限）或課程標記；匯入／預覽前查驗（import-route）；前端說明（Prepare）。
- [X] T066 [US11] 測試 `tests/integration/sheets-service-account.test.ts`（5 項）、`enhancements-rules-view.test.tsx` 新增 1 項、`enhancements-display-flow` 依新規則更新；全套通過。
- [ ] T067 [US11] 人工驗收：在 Google Cloud 建立服務帳戶金鑰、啟用 Drive API、設定 Azure 後，以真實副本測關題寫回、改判、登出與重啟後寫回（需真人）。

### US12 匯入題目修正（2026-11-27）

- [X] T068 [US12] `sheets/import-route.ts`、`http/prepare-routes.ts`：已有題目時回 `QUESTIONS_EXIST`，`replace: true` 才清除題目相關資料後重建；預覽回 `existingQuestions`。網頁 `teacher/Prepare.tsx` 以確認視窗「取代並匯入」重送，預覽顯示取代提示。[FR-043]
- [X] T069 [US12] `teaching/questions.ts`：匯入題的排序改由答案格位置計算；快速建立接在匯入題之後。`activity/results-resolver.ts`：未存題文的匯入題依學習單順序列出。[FR-044]
- [X] T070 [US12] 測試：新增 `tests/integration/import-questions.test.ts`（2 項：先問再取代、任意順序補題文仍依學習單排序且可開始），`apps/web/src/prepare.test.tsx` 新增確認視窗 1 項；全套通過。
- [ ] T029 人工驗收：線上 1 位老師＋2 組不同裝置走完第 2 版流程（需真人）。


## Phase 9 — US8 新活動固定第2版（憲章2.0.0，已完成）

使用者明確要求本次plan同步任務，因此追加下列任務；不是本輪已實作。原T001～030標記不改，原T029不得因文件同步而勾選。以research.md的receipt／scope決策與quickstart矩陣為驗收依據。

- [X] T031 [US8] 先建立 `tests/integration/new-activity-policy.test.ts` 與隔離建立fixture：普通首次缺省／明示2均2，明示1／base拒絕、name0/80/81、duration0/1/3600/3601/null、字串版次／未知欄位／4KiB、無會話／無教師grant／TA；驗每種拒絕零活動／receipt副作用並捕捉目前省略走舊分支缺口。[FR-018/019/021/023]
- [X] T032 [US8] 先在 `tests/integration/new-activity-replay.test.ts` 種原name-only、create-intent與classroom-create（省略1／明示1／明示2）成功紀錄，按原契約10次重播仍同活動；名稱／duration／profile／edition／scope改變及撤銷者拒絕，普通↔course／courseA↔B不補掛或回假courseId；同ID並發只1場。補舊course最小name/requestId HTTP重播：還原wrapper固定2後驗原hash；刪除後同UUID按新建立回新2 ID、明示舊版拒絕（不是復原）。保留原hash及回應不改。[FR-020/022/023]
- [X] T033 [US8] 先在 `apps/web/src/new-activity-policy.test.tsx` 測沒有006 checkbox或新建舊選項、固定2說明及payload、busy／失敗保留名稱、teacherId隔離／壞storage、舊pending原payload與UUID不先補2，原未成功舊版拒絕後只在使用者明確新建才換UUID；已知刪除／404停止原pending自動重送、提示不可恢復，明確新建才換UUID；涵蓋Courses與Demo同路徑。[FR-018/019/022/023]
- [X] T034 [US8] 先在 `tests/integration/new-activity-compatibility.test.ts` 建四政策×三階段共12個歷史seed，含prepare改版後開始、原2不降；逐列比版本／答案／分數／收件／優先／正式結果、001～008 checksum與007 DEFAULT1，無規則列不補；舊unknown/blocker不動。歷史seed不經公開舊版新建，也不新增production測試旗標。[FR-017/020/024] 另種歷史2 prepare／answer未開單位，未公布分數刻意改變最低組，驗仍用原score state/result_revision；已開快照逐欄不變。
- [X] T035 [US8] 新增 `apps/server/src/activity/create-policy.ts` 共用writer政策並由 `teaching-engine.ts`／`db/worker.ts`委派；同交易重驗teacher資格／trusted scope、先按原receipt kind重播，無原操作才拒舊版／缺省2，保存activity/rules2/create_operation/activity-create-v2 receipt。新digest含scope、課程綁定同交易，6位碼檢全部活躍且有界重試；不改已發布SQL／舊列／原receipt，不做Google I/O。按入口選舊parser：course最小body注入舊wrapper2，standalone省略1；刪除無成功紀錄時走新建立。跑T031/T032/T034。[FR-018/020–024] 提供creationPolicyOrigin唯讀解析；僅精確建立關聯的新kind及合法原2回應為新來源，舊kind/無標記historical，新kind損毀拒絕；新來源同首次建立交易保存，重播不改。
- [X] T036 [US8] 修改 `http/prepare-routes.ts`，所有普通首次建立都進共用有界FIFO／writer，不因缺rulesVersion走 `prepare.ts:createActivity`；保持4KiB／同源／錯誤／Retry-After與201/200，合法舊參數的語意拒絕必須在原重播核對後；舊helper僅歷史相容／隔離seed，無公開新建舊版旁路。[FR-018/021–024]
- [X] T037 [US8] 同步 `courses/courses.ts`、`http/course-routes.ts`及 `courses/Courses.tsx` 的trusted course scope、owner／teacher grant與角色／history重驗；新建固定2且原子綁課；重播核原course_id、不得UPDATE補掛／轉掛，200回應維持008。補同course最小原HTTP body重播原2且不改receipt；跑跨scope、TA及已有普通活動的回歸。[FR-018/022/023]
- [X] T038 [US8] 修改 `teacher/Prepare.tsx` 移除classroom勾選及分支、新意圖明示2、固定說明；保留舊pending完整可驗欄位與原UUID、重播成功開原活動、未成功舊版錯誤不自動改意圖／重建。已知刪除／404後停重試、提示明確新建換UUID；Demo沿同一UI，不建立額外舊版入口；跑T033，不移除其他已存在活動的操作。[FR-018–023]
- [X] T039 [US8] 整理 `tests/fixtures/{teacher-onboarding,bonus,scoring,enhancements}`、`legacy.ts`／`flow.ts` 等：新入口fixture明確期待2；歷史base／extended／1版改隔離舊DB或seed並保留成功receipt，不靠POST舊政策、不偷改舊分數斷言；保留006／007／008及Desktop／Web OAuth假回歸。[FR-017/020/022/024] 歷史2保留舊classroom-create／無標記，不補新kind；新2 fixture經共用政策取得合法activity-create-v2關聯。
- [X] T040 [US8] `sheets/verify-classroom.ts`、`tests/load/display-timing.ts` 新建立明示2並同步預期；`tests/load/run.ts`／`enhancements-mixed.ts` 新增僅classroom-v1可用的 `--rules-edition=1|2`，預設1明示歷史seed，2設定走共用新建立政策；錯值／未知旗標拒絕，輸出實際edition，不混稱負載。第2版送完整題組同一wager，oracle驗全對+w／任錯-w一次、head-only與其餘子題0、單一正式得主、4/2/1及重播不重算；第1版保留原逐題payload與oracle。新建本身零Google呼叫，工具真人寫表仍需原明確授權。[FR-018/020/024] 負載另標historical-edition2與fixed-v2-published，舊1/舊2/新2各用自己的優先oracle；來源從DB證據核實，不讓旗標指定正式來源。
- [X] T041 [US8] 在new-activity-policy／replay及course-accounts測試補HTTP全部錯誤映射、合法4096bytes及4097拒絕、unknown欄位、同ID同／異意圖並發、teacher撤銷／TA／course owner變更／跨scope；驗授權先於receipt、錯誤不洩漏payload或秘密、失敗全回滾且不占網路I/O。[FR-018/021–024] 補客戶端creationPolicyOrigin偽造400、新kind關聯/快照損毀開題409 POLICY_ORIGIN_INVALID且零副作用。
- [X] T042 [US8] 新增 `tests/integration/new-activity-flow.test.ts`，串3入口×2模式6情境與12舊活動、舊成功重播／老師UI草稿、課程不補掛；新建後走單位押注／多選／前五名／聊天及開始／結束，確認當前功能可用、0個建立導致的Google read/write/clear，舊unknown持續阻擋。記SC-004～007實際結果，不將T029真人代勾。[FR-018–024/SC-004–007]
- [X] T043 [US8] 用Node24依quickstart執行typecheck/build/test/test:integration、actual main本機/cloud隔離煙霧，保留舊模式／edition1及新版2的40端三輪、80端160/s recovery/end各60s、退載≤5s，核已接受筆數／原序／分數、0斷線與限流；記實際edition與指令，失敗修正後重跑受影響項，未跑不代稱。保留未完成人工驗收。[FR-017/018/020/024/SC-003–007]
- [X] T044 [US8] 最後核對spec／plan／research／model／contract／tasks與三圖PNG及程式一致；圖變更用CLI重產並檢視，在acceptance.md記新增案例真實通過／未執行，原T003／T028歷史與T029未完成保留；只勾實際完成的新任務，不自動commit/push／部署／合併。[憲章I–VI]

### 新增任務順序與證據

唯一順序：T031～034 → T035～040 → T045 → T046 → T047 → T041～043 → T044；T040先備負載資料與oracle、T047接優先競爭、T043實跑、T044最後收尾。章節及ID保留供追溯，不代表數字排序即執行順序。

T031～044各需正常與邊界證據；現有T001～028、T030共29項保持原完成標記，T029仍未完成。總47項，既有完成29、未完成18；這是任務狀態，不是此次新政策已完成29項。研究及文件檢查不代替新功能驗收。

## Phase 10 — 使用者補充規則回歸（已完成）

T004～013原完成標記屬歷史證據；本次明定「已公布」分數來源後仍須新增測試，不能沿用舊勾選宣稱通過。

- [X] T045 [US1/US2] 新增 `tests/integration/parity-published-priority.test.ts` 與補強parity-unit-scoring：逐題已公布總分並列最低、全0、負分、未公布判分排除、public_version快照、關榜仍同資料集、晚加入與之後改判不改資格、非優先2999拒絕／3000可答、關保底立即答／開始後改開關拒絕；題組缺題／不同wager整份拒絕、全對加一次、任錯含pending扣一次、多錯不重扣、pending零分、0下注、單一正式得主、改判與同requestId不重算。保留原序及頭小題唯一記帳。[FR-001/003/004/007] 補U3新舊2同分差資料：歷史2 prepare開始／answer下一未開單位原算法；新2才公布算法，既有快照不重算；舊重播維持historical、缺標記沿舊、新kind損毀拒絕。
- [X] T046 [US2] 修改 `activity/priority-snapshot.ts` 新來源第2版逐題分支，重用 `teaching-snapshot.ts:publishedScores`同一已公布資料集或抽純查詢避免循環依賴，score_basis_version存public_version；開題交易凍結最低與資格一次，關閉source=none，所有拒絕不得部分寫入。第1版算法、全題前場配對、既有版次／DDL不動；跑T045。[FR-007/014/017/020] 共用來源resolver精確連create_operation到建立receipt並核teacher_id=owner_teacher_id；抽共用內部公布分數查詢保留groupId供快照，公開榜單白名單不增ID；historical2保留原全部score state/result_revision，只有fixed-v2-published用公布分數；不改既有快照或補標記，損毀新證據開題全回滾。
- [X] T047 [US1/US2] 補 `apps/web/src/parity-view.test.tsx`／整合回歸（檔名依現有測試定位）：一個題組下注與一次交卷、清楚說明已公布最低三秒、老師保底開關；teacher/student/results/CSV/report與Sheet計畫單一題組得主一致；零Google副作用。將新2優先競爭與整單位payload/oracle納入T040/T043負載；NP-13～18及RU-01～06結果逐項記acceptance，未跑保留。先T045/046/047再T041～044，不代勾T029。[FR-001–004/007/014/024] NP-19～23覆蓋U3來源及I2順序，驗老師/課程/Demo來源一致；原人工門檻保留。

本輪共47項，完成29項均為原標記，未完成18（新增17＋T029）；本次新增T045～047全部未完成。T044必須最後完成，T029及兩組共同確認仍需實際人工證據。

## 2026-11-26 實作中途紀錄（目前狀態見末節）

T031～042及T045～047本機實作與對應自動驗證完成；既有29項保留，共44/47完成。T043歷史過載矩陣及T044最終圖碼／紀錄收尾中；T029真人及兩組共同確認未完成。上方較早的「全部待實作」及29/47是規劃當時紀錄，不代表目前狀態。

### 本輪最終狀態

2026-11-26：T031～047全部已完成本機實作與對應自動驗證，總46/47完成；唯一未勾選T029，且兩組共同、真人Google、手機、投影及Azure人工項維持未完成。T043歷史／新版40與80端矩陣已通過；T044文件與圖碼核對及PNG重產完成。實際測試指令、初次失敗與修正、結果及限制記acceptance.md末節。實作已於提交 aa25a1a 推送至 main（尚未部署到 Azure）；沒有修改正式DB或憑證。
- [x] T071 [US7] 學生端結果頁的「公用成績」只出現一次：規則第2版活動結束後已由結果頁顯示，延伸結果不再重複（第1版不變）。測試：apps/web/src/student-public-scores-once.test.tsx。
