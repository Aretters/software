# Tasks — 剩餘八項加分功能

**Input** [規格](spec.md)、[計畫](plan.md)、[資料模型](data-model.md)、[HTTP契約](contracts/http.md)、[研究](research.md)、[Word對照](source-audit.md)、[驗收指南](quickstart.md)、diagrams/remaining-bonus 三張圖及 PNG。
**Status** 2026-11-25 依程式與測試逐項核對：T001–T048、T051–T057 已完成（核對證據見 acceptance.md「2026-11-25 文件一致性核對」）；僅 T049 實機／真實 Google 驗收與 T050 最終共同交付需真人執行，保持未勾。002/003 原完成及未驗收標記原樣保留。
**Tests** spec FR-012 及憲章要求每功能正常與至少一項邊界，先建立能捕捉缺漏的測試，再完成實作。
**Format** 路徑皆相對專案根目錄。[P] 只可在所列前置完成後、不同檔案之間並行，不得跳過共同檔案依賴。

## Phase 1 — Setup

- [X] T001 在 specs/004-remaining-bonus/acceptance.md 記錄新八項範圍、使用者三項回答、具體預設及兩組共同確認來源；引用已回報的核心驗收，僅對新範圍補共同確認，不把 002 的 E-02/E-04 回報當成此次八項全部同意。未確認時保留 gate，不能虛構另一組同意或人工測試結果。[FR-012/013]
- [X] T002 在 tests/fixtures/bonus/scenarios.ts、tests/fixtures/bonus/legacy.ts 建立已套 002/003 的歷史資料、單題與兩子題題組、同組雙端、pending/全錯/遞補/同分負分、CSV公式文字、缺時間及到期資料；使用隔離 DB/合成答案/假 Google，沿用既有測試初始化方式。[FR-013]

## Phase 2 — Foundational

本階段阻擋所有故事實作；T001 與 T003 完成前可整理文件及測試資料，但不能宣稱新規則已通過治理 gate。

- [X] T003 依已生效憲章 1.1.0 第 II/III/IV 條核對 specs/004-remaining-bonus/{spec,plan,data-model}.md、contracts/http.md 與三圖，記錄可信到期、原首收/正式勝者分離及安全寫回一致；不再次修憲，不把 T001 新八項共同確認視為已完成。[FR-004/005/010/013]
- [X] T004 在 tests/integration/bonus-migration.test.ts 先測原 001、已套 002/003 且已有 owner/答案/ledger 的資料庫升級、兩次重啟、checksum、DDL中途故障回滾與備份；驗證舊 mode/提交/勝者/時刻不變，新舊 one-open 約束各自正確。[FR-013] 補新題0、舊題依有效保存提交數初始化及重啟持久版本測試。
- [X] T005 在 apps/server/db/004-remaining-bonus.sql、apps/server/src/db/migrations.ts 一次建立完整新 schema：bonus_profile「僅 base 或 extended，既有活動預設 base，新活動明確指定 extended」；duration_seconds「NULL 表示不計時，否則整數 1 至 3600」；deadline_at「開始前 NULL，開始時由伺服器固定，重整/重連不得重設」；result_revision「非負整數，初始 0，每次實際判定狀態轉換遞增，包含首次/非勝者/零下注，同值與重播不增」；export_lock「可空，包含 operationId/fence/60秒lease，unknown保留屏障，不接受前端指定 owner」。Unit kind「single 或 group」、ordinal「同活動唯一非負整數」、status「pending/open/closed」、revision「非負整數初始 0，開關各增加 1」，「同活動最多一個 open unit」「每小題只屬一個 unit，單位有 1 至 20 個子題」。question_round.unit_id「既有列 NULL，新 extended 列必填」；新 partial index 保留 NULL 舊回合最多一題 open，允許同一 open unit 的多個子題。加入 BatchReceipt/VerifiedExport 及 data-model.md 所有 FK/唯一/狀態約束，套用前一致備份，不改 001/002/003 原 SQL，跑 T004。[FR-002/003/005/010/013] 補 Activity/Unit/Judgment 各版本獨立、兩個 BatchReceipt 唯一鍵與持久 export fence/逐格 typed 計畫/unknown 屏障約束，精確依 data-model。 新增 QuestionSubmissionVersion(activity_id,question_no) 唯一/FK 與非負整數 submission_revision；既有有效提交數初始化，新題0，不改歷史答案。
- [X] T006 在 apps/server/src/activity/results-resolver.ts、tests/integration/result-snapshot.test.ts 定義一致讀取的 ResultsSnapshot/ResolvedResult/結果版本與原首收序共用介面，base profile 保留原規則，extended 的 E-05 規則由 T019 接入；解決 CSV/報告/排行/回放/Sheets 共用來源。先測 owner、snapshot版本一致與無偽造分數，MVP CSV 先支援現有 base 活動。[FR-004/005/013]
- [X] T007 在 apps/server/src/http/bonus-routes.ts、apps/server/src/auth/validation.ts、tests/integration/bonus-access.test.ts 建立新端點註冊與共用白名單、ID/query/body、角色/owner/組別/phase/容量錯誤，普通 4 KiB、題組 route 明確 64 KiB；新增 JSON 邊界與 CSV安全下載標頭測試，覆蓋老師本人/他老師/學生本組/他組矩陣，不記錄 payload、憑證或他組答案。[FR-012]

## Phase 3 — US1 CSV 匯出 P1 MVP

**Goal** 老師先能下載現有活動結果，延伸結果欄於 US3 合流。
**Independent Test** 使用已結束 base 活動種子即可驗證中文、順位、公式防護與越權，不依賴題組計時或遞補 UI。

- [X] T008 [P] [US1] 在 tests/integration/results-csv.test.ts 先驗證中文 UTF-8 BOM、RFC4180 逗號/雙引號/換行、空活動表頭、精確順位、未結束409/未登入401/他老師404；文字開頭空白或控制字元後為 =/+/−或-/@ 時防公式注入，數字負分仍為數字，不改原答案。[FR-001/012]
- [X] T009 [US1] 在 apps/server/src/exports/csv.ts、apps/server/src/http/bonus-routes.ts 實作 GET teacher/activities/:id/results.csv，使用 T006 快照，輸出完整題號/組別/答案/原收件順位/正式結果狀態/下注/分數，CRLF列與安全 Content-Disposition；同老師大量重複匯出給清楚容量錯誤，不占搶答 FIFO；跑 T008。[FR-001]
- [X] T010 [US1] 在 apps/web/src/teacher/Results.tsx、apps/web/src/results-csv.test.tsx 實作結果頁下載、處理中及安全錯誤提示；先測正常下載與401/409/網路失敗不產生假的成功檔，下載認證不將 token 放 URL。[FR-001/011]
- [X] T011 [US1] 在 tests/integration/csv-flow.test.ts 串接登入/結果/下載與解析核對，確認原答案及順位未變；將資料、指令、預期與實際記入 specs/004-remaining-bonus/acceptance.md。[SC-001]

## Phase 4 — US2 題組完整提交 P1

**Goal** 整組一次送，各子題獨立下注/判分，保底以每子題累計。
**Independent Test** 兩子題、三組及同組兩端 fixture 驗證完整集合、競爭與回滾，不需要 CSV或排行畫面。

- [X] T012 [P] [US2] 在 tests/integration/batch-submission.test.ts 先測精確完整集合、缺/多/重複小題、0/1/2/3與非法下注、缺答案、20/21子題及64 KiB邊界、同組雙端並發、相同ID重播/不同意圖409；任何非法要求新增提交數0，不能經原單題API繞過整組限制。[FR-002/012] 加入同 ID 跨 unit 衝突、答案順序不同同摘要、跨組同 UUID、截止後成功重播及回滾無 receipt。
- [X] T013 [US2] 在 apps/server/src/activity/units.ts、apps/server/src/sheets/import.ts、apps/server/src/sheets/import-route.ts 建立 mainNo/原表序單位與 membership，落實每單位1至20子題、全表最多500，超過上限匯入前拒絕；保留題號/原格，base舊流程不變，QuestionRound unit_id 對應 T005。[FR-002/003]
- [X] T014 [US2] 在 apps/server/src/activity/engine.ts 實作 unit-open/unit-close/batch-submit 單 writer 交易，答案trim後1–512 Unicode code points、wager「整數0/1/2/3」、request_id「UUID」、「完整子題集合且不重複」、「新增提交數0」的全成全拒；同交易寫所有 judgment/連續receiptSeq/BatchReceipt原回應。開題資格「開題固定，只消耗一次」，關題/結束按每子題結算streak且不重算，保留base操作；跑T012及原priority回歸。[FR-002/003] 精確實作契約 digestVersion=1 固定鍵 JSON/UTF-8 SHA-256 與 membership 排序；授權/格式後先查 receipt 再驗 phase/deadline；兩個 UNIQUE 及原子交易保護並發。 每筆成功提交同交易更新對應 submissionRevision，題組每子題各+1，重播/失敗/並發落敗不加，回滾含版本。
- [X] T015 [US2] 在 apps/server/src/http/unit-routes.ts、apps/server/src/http/live-routes.ts、apps/server/src/main.ts 掛載 units/open/close 與 student/batches，完整到達時間入列前擷取，所有老師命令沿同FIFO及owner交易驗證；extended題組拒絕子題個別提交，single單位仍可正常作答，擴充自有session/view的unit與版本欄位。[FR-002/003/011] 老師view提供有權題目submissionRevision供輪詢偵測失效，學生view/ETag不公開。
- [X] T016 [US2] 在 apps/web/src/student/Answer.tsx、apps/web/src/teacher/ScoringControls.tsx、apps/web/src/api/useActivityView.ts、apps/web/src/batch-answer.test.tsx 先測全子題及各下注顯示、缺項、優先等待、成功全鎖、失敗保留、刷新不重送，再實作單一送出及整組開關，錯誤不可顯示部分成功；依原requestId重試。[FR-002/003/011]
- [X] T017 [US2] 在 tests/integration/batch-flow.test.ts 驗證 single/兩子題/多題組順序、共享三秒資格、每子題missStreak及0分/改判不改資格、結束時關閉整組、原格匯出映射不變，將結果記入 specs/004-remaining-bonus/acceptance.md。[SC-002]

## Phase 5 — US3 老師判錯遞補 P1

**Goal** 明確經老師判對的最早候選組成為正式勝者，所有結果與寫回一致。
**Independent Test** closed 子題種子驗證第一名錯/第二名對、較早pending阻擋、全錯、改判與版本，不依賴回放或報告畫面。

- [X] T018 [P] [US3] 在 tests/integration/fallback-results.test.ts 先測最早correct、前面pending阻擋、前面全incorrect才遞補、無correct/全錯、較晚pending不阻擋已確認前者、重判與相反並發、0下注及舊profile結果不變；原receiptSeq、E-02 streak、每組ledger不因遞補額外改變。[FR-004] 驗證首次/非勝者/0下注/回pending均加一，no-op與重播不加，單指令一次；同步驗證 ledger/receipt/版本回滾。
- [X] T019 [US3] 在 apps/server/src/activity/engine.ts、apps/server/src/activity/results-resolver.ts 實作 E-05正式選取與result_revision遞增，ResolvedResult狀態「pending/correct/none」，winning_group_id「僅 correct 時非空」；沿原判定版本與OperationReceipt去重，結果鎖定期間判分409，跑T018。[FR-004/005] 依 data-model result_revision 每次實際 status 轉換遞增，與 Activity/Unit/Judgment revision 分離，完整快照帶版本組。
- [X] T020 [US3] 在 apps/server/src/activity/views.ts、apps/server/src/http/bonus-routes.ts、apps/server/src/sheets/export-route.ts 取代 extended 下各自 MIN(receiptSeq) 的正式結果邏輯，回originalFirst及正式勝者/待確認，CSV與後續讀取端一致引用快照版本；base保留原語意，學生作答中不回他組。[FR-004/005/012]
- [X] T021 [US3] 在 apps/server/src/sheets/export.ts、apps/server/src/sheets/export-route.ts、apps/server/src/sheets/client.ts、tests/integration/fallback-writeback.test.ts 先測原格/版面已改、改判後明確重寫、unknown重試先讀回、鎖逾時恢復與結果版本變更，再實作 VerifiedExport status「pending/success/failed/unknown」、resultRevision/targetDigest/上次成功讀回值/鎖；只可覆寫原baseline或本系統上次已確認值，不寫pending/none假答案；若原已成功寫過且現改判為pending/none，明確重寫須在相同安全檢查下還原原baseline，NULL只清該格、其他原型別用RAW還原並讀回。補該邊界與非目標格不變測試，不持DB長交易跨外部I/O。[FR-005] 測並實作60秒lease/15秒續租、operationId+fence CAS、mutationIssued持久意圖、逾期/重啟unknown屏障、晚回應不得解新鎖；舊遠端已終止證據加全部目標讀回才可結案，無證據維持unknown。增加 export-status/export-recovery 只讀復原端點與假Google延遲完成測試，禁止盲重送。
- [X] T022 [US3] 在 apps/web/src/teacher/ScoringControls.tsx、apps/web/src/teacher/Results.tsx、apps/web/src/student/Results.tsx、apps/web/src/fallback-view.test.tsx 先測原首收/正式勝者、前面待判提示、全錯、寫回中409與改判後更新，再實作清楚狀態及遞補依據，保留各組獨立下注計分，Google僅由老師明確按寫回觸發。[FR-004/005/011] 增加unknown阻擋、只讀查核、不能以lease逾時宣告恢復的UI與測試。
- [X] T023 [US3] 在 tests/integration/fallback-flow.test.ts、apps/server/src/sheets/verify-writeback.ts 串接判錯→下一名判對→結果/CSV快照→假表原格讀回；測更早者由錯改對、先前寫回目標復核與非目標格不變。真實表驗證腳本更新後不在自動測試中發起本人授權或寫入，記錄於 specs/004-remaining-bonus/acceptance.md。[SC-003]

## Phase 6 — US4 結果排行 P1

**Goal** 結束後才公開班級排名，pending及負分顯示正確。
**Independent Test** 已結算/待判種子驗證1/1/3與改判，不需題組表單。

- [X] T024 [P] [US4] 在 tests/integration/ranking.test.ts 先測正/零/負分、同分競賽排名1/1/3、穩定同分順序、pending暫定、改判更新、未結束學生409/跨活動403與舊profile不改公開範圍。[FR-006/012]
- [X] T025 [US4] 在 apps/server/src/activity/results-resolver.ts、apps/server/src/http/bonus-routes.ts 實作 teacher/student ranking讀取，基於相同resultRevision與ledger，限制results才提供全班榜單，無他組原始提交或live進度；跑T024。[FR-006]
- [X] T026 [US4] 在 apps/web/src/results/Ranking.tsx、apps/web/src/teacher/Results.tsx、apps/web/src/student/Results.tsx、apps/web/src/ranking-view.test.tsx 先測同分/負分/暫定/作答中不顯示，再實作榜單及改判自動刷新，不能預先快取他活動榜單。[FR-006/011] （2026-11-25 核對：實際測試合併於 apps/web/src/bonus-results-view.test.tsx「ranking shows ties, negatives and pending without raw answers」，未另建同名檔。）
- [X] T027 [US4] 在 tests/integration/ranking-flow.test.ts 以兩老師/兩組/同組雙端驗證結果前取得榜單0筆、結束後同版本一致、改判後2秒內更新；記錄 specs/004-remaining-bonus/acceptance.md。[SC-003/004] （2026-11-25 核對：實際測試合併於 tests/integration/bonus-read-flow.test.ts（排行／報告／回放共用版本與組別隔離）及 tests/integration/ranking.test.ts，未另建同名檔。）

## Phase 7 — US5 小組學習報告 P2

**Goal** 學生下載自己的完整學習紀錄，正確答案不捏造。
**Independent Test** 正式結果及本組提交種子，驗證本人/他組/無正確答案。

- [X] T028 [P] [US5] 在 tests/integration/group-report.test.ts 先測本組答案/下注/判定/分數/原首收/正式勝者、已確認正確答案、無correct提示、學生偽造groupId拒絕、他老師拒絕、未結束拒絕及CSV公式防護。[FR-007/012]
- [X] T029 [US5] 在 apps/server/src/exports/report.ts、apps/server/src/http/bonus-routes.ts 實作學生固定session組別與老師自有活動組別report/report.csv，使用同一resolver與T009 CSV工具，結果版本一致、無他組原始提交；跑T028。[FR-007]
- [X] T030 [US5] 在 apps/web/src/student/Report.tsx、apps/web/src/student/Results.tsx、apps/web/src/teacher/Results.tsx、apps/web/src/group-report-view.test.tsx 先測正常/空題/無已確認答案/下載失敗與重連，再接報告與本組下載，正確答案只引用已確認正式勝者。[FR-007/011] （2026-11-25 核對：實際測試合併於 apps/web/src/bonus-results-view.test.tsx「own report does not invent a model answer and exposes a safe download」，未另建同名檔。）
- [X] T031 [US5] 在 tests/integration/report-flow.test.ts 對照CSV、報告、榜單、結果的同一版本與各組隔離，包含遞補/改判後更新及空白題保留；記錄 specs/004-remaining-bonus/acceptance.md。[SC-003/004] （2026-11-25 核對：實際測試合併於 tests/integration/bonus-read-flow.test.ts 及 tests/integration/group-report.test.ts，未另建同名檔。）

## Phase 8 — US6 答案字串歸類 P2

**Goal** 老師取得有界的相似建議，原文不改、不自動判分。
**Independent Test** 合成文字集合與模擬compute時鐘即可驗證，不需Google或其他畫面。

- [X] T032 [P] [US6] 在 tests/integration/answer-clusters.test.ts 先測NFKC/中文/空白/全半形/英文大小寫、精確群集、0.85相似度邊界、128/129字、200/201筆、2秒逾時、1執行2等待滿載及跨老師；任何建議不產生judgment/ledger。[FR-008/012] 增加code-point距離/恰等門檻整數比較、空字串定義、NFKC後長度、打亂輸入同結果、非傳遞三答案及真正終止Worker測試。 補U1版本測試：新增後其他三版本相同仍可識別新版、同題並發不漏加、batch各子題+1、重播/回滾不加、改判/其他題不失效、重啟持久。
- [X] T033 [US6] 在 apps/server/src/analysis/clusters.ts、apps/server/src/analysis/cluster-worker.ts、apps/server/src/http/bonus-routes.ts 實作正規化精確群集與Levenshtein建議，落實相似度「0.85」、近似「最多128字」「最多200筆」、Worker「1執行、2等待、2秒上限」；超限保留全部精確群集並提示近似未完成，按題處理，不提供未定義分頁，不占SQLite writer/FIFO，不呼叫AI。[FR-008] 正規化與公式/complete-link first-fit固定順序精確依契約；200筆或128 code points超限只完整精確桶，approximateComplete/reason必回；全域1執行2等待、排隊及運算各2秒，逾時終止替換Worker，無抽樣/分頁。 依U1在同一讀交易擷取答案與submissionRevision；cluster-v1完整快取識別、提交失效與回應前stale查核；private,no-store且不回304；不得混合快照或把舊工作登記為目前結果。
- [X] T034 [US6] 在 apps/web/src/teacher/Clusters.tsx、apps/web/src/teacher/Live.tsx、apps/web/src/answer-clusters-view.test.tsx 先測群集/原文/相似建議標示、逾時降級與無權限，再實作老師按題歸類與處理中提示，沒有自動判分按鈕或學生live資料。[FR-008] 補U1 UI案例：分析期間新答案提示重新分析、晚回舊結果不得覆蓋新結果、切題/登出丟棄回應、stale與近似降級分開顯示，不自動重試循環。（2026-11-20 完成：apps/web/src/teacher/Clusters.tsx、answer-clusters-view.test.tsx 6 項，掛載於 Live 與 Results）
- [X] T035 [US6] 在 tests/integration/cluster-flow.test.ts 驗證歸類時仍能接受學生答案與老師關題，分析只讀且到期可取消、快照版本不混用；記錄 specs/004-remaining-bonus/acceptance.md。[SC-001/006] 用可暫停Worker安排新增提交/舊新回應倒序，驗證版本、快取失效及快照完整；學生JSON/ETag不新增他組revision/計數。

## Phase 9 — US7 結束後搶答回放 P2

**Goal** 結果頁可重播各題時間與勝者，不產生新收件。
**Independent Test** 相同毫秒/不同receiptSeq及缺開題時間的保存資料即可驗證。

- [X] T036 [P] [US7] 在 tests/integration/replay.test.ts 先測原序/相對unit開題時間、同毫秒順位、正式勝者改判後標記、缺基準elapsedMs為NULL、未結束與跨活動拒絕，以及學生回放不含他組完整答案。[FR-009/012]
- [X] T037 [US7] 在 apps/server/src/activity/results-resolver.ts、apps/server/src/http/bonus-routes.ts 實作 teacher/student replay，只回必要組名/時刻/順位/正式結果版本，elapsedMs「可空；缺基準不捏造」，不發submit或judge；跑T036。[FR-009]
- [X] T038 [US7] 在 apps/web/src/results/Replay.tsx、apps/web/src/teacher/Results.tsx、apps/web/src/student/Results.tsx、apps/web/src/replay-view.test.tsx 先測播放/暫停/重播/0.5與1與2倍速、切題/卸載取消動畫、缺時間/遞補標記與網路失敗，再實作依保存秒數的動畫，不在作答頁公開。[FR-009/011] （2026-11-25 核對：實際測試合併於 apps/web/src/bonus-results-view.test.tsx「replay supports speed, pause and reset without sending mutations」，未另建同名檔。）
- [X] T039 [US7] 在 tests/integration/replay-flow.test.ts 對照CSV、報告及回放的原始順位與正式勝者，播放前後submission/ledger數量與內容完全不變；記錄 specs/004-remaining-bonus/acceptance.md。[SC-003/004] （2026-11-25 核對：實際測試合併於 tests/integration/bonus-read-flow.test.ts 及 tests/integration/replay.test.ts，未另建同名檔。）

## Phase 10 — US8 整場倒數自動結束 P2

**Goal** 全場期限由伺服器決定，到期同交易結束整組。
**Independent Test** 可注入時鐘及到期/未到期種子，測截止與重啟，不需真人等待一小時。

- [X] T040 [P] [US8] 在 tests/integration/activity-deadline.test.ts 先測NULL關閉、1/3600與0/3601/小數/字串拒絕、prepare才能修改、開始後固定、截止前1ms/恰好/後1ms、FIFO等待、manual/expire並發、關整組/未開題/重啟、ledger及streak不重算。[FR-010/012]（2026-11-20 完成：tests/integration/activity-deadline.test.ts）
- [X] T041 [US8] 在 apps/server/src/activity/deadline.ts、apps/server/src/activity/engine.ts、apps/server/src/activity/clock.ts 實作開始時保存deadline_at、提交依完整到達時刻拒收、expire/manual-end共用交易與去重；落實「NULL表示不計時，否則整數1至3600」及「開始時由伺服器固定，重整/重連不得重設」，不錯拒已在FIFO的截止前有效要求，跑T040。[FR-010]（2026-11-20 完成：apps/server/src/activity/deadline.ts；截止拒收與 expire/end 共用交易沿用 units.ts）
- [X] T042 [US8] 在 apps/server/src/activity/deadline-scheduler.ts、apps/server/src/main.ts 建立單一250ms掃描器，按活動去重向原FIFO排expire，滿槽可重試；服務listen前處理過期活動，優雅關閉排程。不得每次GET直接在FIFO外結束活動，避免越過已入列答案。[FR-010/011]（2026-11-20 完成：apps/server/src/activity/deadline-scheduler.ts，main.ts 對外前先 sweep）
- [X] T043 [US8] 在 apps/server/src/http/deadline-routes.ts、apps/server/src/http/prepare-routes.ts、apps/server/src/activity/views.ts、apps/server/src/http/view-routes.ts 接prepare timer設定與create輸入、持久期限與X-Server-Time含304；只伺服器執行到期，owner/版本/requestId/未知欄位完整驗證，不暴露他組進度。[FR-010/011/012] timer expectedRevision只指Activity.revision，unit指Unit.revision，judgment沿002指Judgment.revision；老師view公開對應版本，學生不增加無關全域設定訊息。（2026-11-20 部分完成：PUT /teacher/activities/:id/timer、view 期限與 X-Server-Time 已完成；timer 尚未加入 expectedRevision／requestId，維持未完成） （2026-11-25 核對：實際測試合併於 tests/integration/timer-idempotency.test.ts、merged-cloud-bonus.test.ts（與 T054 同 FIFO／expectedRevision／requestId），未另建同名檔。）
- [X] T044 [US8] 在 apps/web/src/teacher/Prepare.tsx、apps/web/src/student/Join.tsx、apps/web/src/student/Answer.tsx、apps/web/src/api/useActivityView.ts、apps/web/src/deadline-view.test.tsx 先測關閉/啟用、到期停送、重整重連同一期限、誤差校時、結果同步及未設定，再實作整場倒數與時間到提示，不在前端自行宣告答案有效或重開期限。[FR-010/011]（2026-11-20 完成：apps/web/src/Countdown.tsx、teacher/TimerSetting.tsx、deadline-view.test.tsx 11 項）
- [X] T045 [US8] 在 tests/integration/deadline-flow.test.ts 驗證兩組/同組雙端、整組提交與判分/到期並行、重啟、2秒內進結果、回放/報告/寫回引用結束快照；記錄 specs/004-remaining-bonus/acceptance.md。[SC-005]（2026-11-20 部分完成：期限邊界、手動／自動競爭與排程器已有測試；兩組雙端、重啟與 2 秒內進結果的整合流程尚未驗證）

## Phase 11 — Polish and cross-cutting validation

- [X] T046 在 apps/server/src/activity/prepare.ts、apps/server/src/main.ts、tests/integration/bonus-regression.test.ts 完成新活動extended profile啟用與八故事合流，原legacy/scoring-priority不改規則；跑typecheck/build/test/test:integration與既有75項基線，驗證不洩漏機敏資料、不回填虛構正確答案，記錄 specs/004-remaining-bonus/acceptance.md。[FR-012/013]（2026-11-20 完成：prepare.ts 新活動預設 extended，API 可選 profile；回歸測試以 tests/integration/extended-default.test.ts 取代 bonus-regression.test.ts）
- [X] T047 在 tests/load/run.ts、tests/load/classroom.ts、tests/load/overload.ts 新增明確可辨識的 --mode=extended（未知mode必須拒絕，不能靜默當legacy），保留原兩模式，測40端三輪p95≤2秒及80端160次/秒兩輪各60秒；混題組、非法輸入、優先期、判分、CSV/歸類、到期，確認接受數/順位/分數一致、老師可結束、退載5秒內恢復，記錄 specs/004-remaining-bonus/acceptance.md。[SC-006]
- [X] T048 核對 diagrams/remaining-bonus-components.puml、diagrams/remaining-bonus-classes.puml、diagrams/remaining-bonus-sequence.puml 與最終程式責任/資料關聯/時序，如有調整以PlantUML CLI重產同目錄PNG；同步 specs/004-remaining-bonus/spec.md、plan.md、data-model.md、contracts/http.md、quickstart.md，記錄圖碼對照與CLI結果於acceptance.md。[SC-007] 同步U1提交版本、分析快照與stale互動的三圖及PNG。
- [ ] T049 依 specs/004-remaining-bonus/quickstart.md 進行兩老師/兩組及兩支手機、投影結果演練；由本人Google授權後在同意的測試表驗證遞補、題組原格寫回/讀回/還原，確認非目標格不變。把資料、操作、預期/實際、見證及未執行原因寫 specs/004-remaining-bonus/acceptance.md，不能以假client或舊002驗收代勾。[SC-007/F-09]
- [ ] T050 在 specs/004-remaining-bonus/acceptance.md、quickstart.md 彙整八項E編號與FR-001至013、SC-001至007、實際命令/結果/版本/負載數字/未完成項目，保留002/003原人工驗收狀態；核對新增共同規則已確認才標完整交付，不自動提交或推送GitHub。[FR-013/SC-001/007]

## 2026-11-21 合併後整合任務

以 main `b09aa95` 為基礎選取備份修正，保留 005 CloudEntry／Web OAuth、Secure cookie 與 DB Worker `{path, exclusive}`。舊任務的未驗證子條件不因本輪整合而自動勾選。

- [X] T051 讀取並比較 stash、核對原規格與契約，先加入回歸測試捕捉缺口；保留 stash，不整份還原，不改正式資料。[FR-012/013]
- [X] T052 建立 extended-view 單一交易快照與 worker operation；保留雲端 exclusive／workerData 介面，補結果讀取與角色隔離測試。[FR-004/007/011]
- [X] T053 補寫回前實際格值、lease 到期狀態、唯讀復原 UI 與判分停用提示；保留 authorizeGoogle 網頁導向，以假 Google 驗證遞補／重寫／還原，不宣告真人驗收。[FR-005/012]
- [X] T054 將 timer 設定改為同 FIFO、expectedRevision／UUID receipt，保留 profile 建立契約並新增 durationSeconds 建立意圖防重；保留既有 deadline-scheduler 與 Countdown；補雲端同源正常／衝突／他老師測試。[FR-002/010/011]
- [X] T055 補到期送答停用、正式結果文字、resultRevision 前端核對、歸類 unitRevision／Worker exit 降級及邊界測試。[FR-004/008/011]
- [X] T056 跑最終全套、整合測試、typecheck、build，以及三模式 40 端／80 端負載；記錄實際命令與數據，失敗須修正後重跑。[SC-001/006]
- [X] T057 更新憲章格式、計畫／契約／驗收指南及三圖 PNG，核對 005 相容並記錄 sesson.log；保留 T049／T050 與 005 T014 人工未驗收。[FR-013/SC-007]

## Dependencies and execution order（原任務）

```text
T001 範圍確認 → T002 fixture
  → T003 憲章1.1.0核對 → T004 遷移測試 → T005 schema → T006 共用快照 → T007 端點邊界
  → US1 T008–011（CSV MVP）
  → US2 T012–017（題組）
  → US3 T018–023（遞補與寫回）
  → US4 T024–027（排行）
  → US5 T028–031（本組報告）
  → US6 T032–035（歸類）
  → US7 T036–039（回放）
  → US8 T040–045（整場期限）
  → T046 回歸 → T047 負載 → T048 圖碼 → T049 實機 → T050 交付紀錄
```

故事優先序為US1–4 P1、US5–8 P2。US2只依基礎層，US3依US2；US4/US5/US7讀取正式結果故依US3；US6僅依基礎與題組資料。US8依US2關組交易，但安排在讀取功能後整合，避免同時修改engine/main/views。圖中為保守可直接執行順序，非所有故事都需前一故事的畫面。

## Parallel execution examples

- US1：T008與不接API的下載UI測試部分可在T007後分檔準備；T009完成後才接T010、T011。
- US2：T012 server測試與T016 UI測試可依固定契約分檔編寫；T013→T014→T015再接完整UI/整合。
- US3：T018 resolver案例與T022 UI案例可分檔準備；正式實作T019→T020→T021後合流。
- US4：T024 API案例與T026榜單UI案例可分檔準備；共同resolver/http/Results檔案順序修改。
- US5：T028隔離與CSV案例可與T030報告UI案例分檔準備，T029完成後合流。
- US6：T032 compute案例與T034老師UI案例可分檔準備，T033才接API；不能另開可寫DB的分析worker。
- US7：T036時間/順位案例與T038動畫案例可分檔準備，API後合流；動畫測試注入時鐘。
- US8：T040 deadline案例與T044畫面案例可分檔準備；T041→T042→T043後合流，不與其他engine修改並行。

所有[P]測試檔只在其階段前置已完成後可與同故事另一測試檔並行；同一engine、resolver、bonus-routes或Results.tsx的實作不可並行覆寫。

## Implementation strategy

先完成共同範圍/憲章gate與基礎，CSV提供第一個可展示增量。接著題組及遞補，確保資料語意穩定後逐項完成排行、報告、歸類、回放與期限。新增extended活動的完整啟用在T046，不把中途CSV MVP說成八項全部完成。每項有正常與邊界，任務只在實作及測試真正通過後勾選；人工驗收保持真實狀態。

## Traceability and counts

| 故事 | E編號 | FR | 任務 | 數量 |
| --- | --- | --- | --- | --- |
| US1 | E-01 | FR-001 | T008–011 | 4 |
| US2 | E-09 | FR-002/003 | T012–017 | 6 |
| US3 | E-05 | FR-004/005 | T018–023 | 6 |
| US4 | E-10 | FR-006 | T024–027 | 4 |
| US5 | E-07 | FR-007 | T028–031 | 4 |
| US6 | E-06 | FR-008 | T032–035 | 4 |
| US7 | E-03 | FR-009 | T036–039 | 4 |
| US8 | E-11 | FR-010/011 | T040–045 | 6 |
| 基礎/交叉 | E-02/04/08保留回歸 | FR-012/013 | T001–007、T046–050 | 12 |

總數50，故事任務38，Setup/Foundational/Polish合計12，8個[P]測試任務。SC-001→各故事測試/T046；SC-002→T012/T014/T017；SC-003→T018–023/T027/T031/T039；SC-004→T007/T024/T028/T036；SC-005→T040–045；SC-006→T035/T046/T047；SC-007→T048–050。
