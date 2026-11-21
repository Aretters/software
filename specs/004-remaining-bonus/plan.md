# Implementation Plan — 剩餘八項加分功能

**Git branch** main | **Feature** 004-remaining-bonus | **Date** 2026-11-21 | **Spec** [spec.md](spec.md) | **Status** 自動化整合實作中；人工驗收仍待完成

## 合併後實作調整（2026-11-21）

以 `b09aa95` 的 005 雲端組裝為基礎；CloudEntry、Web OAuth、Secure cookie 及 DB Worker `{path,exclusive}` 保留。extended-view 在 writer 的單一交易整合總分／判定／正式結果／版本與寫回狀態。排程沿用 `deadline-scheduler.ts`，畫面沿用 `Countdown.tsx`，不引入第二套排程。timer 設定沿同 FIFO，以 expectedRevision／requestId 保護；建立 API 同時保留 profile 並支援 durationSeconds，其初始意圖存 operation_receipt。寫回前將本次實際格值保存為 before_json，未知寫回由老師只讀查核，不自動重送。結果頁持續使用 authorizeGoogle 保留雲端授權導向。

本輪 T051–057 對應選取整合與回歸，不以備份既有勾選取代原任務驗收。真實 Google、手機、投影及共同交付保持未完成。

## Technical Context

TypeScript strict、Node.js 24、React、Vite、現有 CSS、Fastify、better-sqlite3 WAL、單 writer Worker、有界 FIFO、Vitest。沿用 002 的回合/下注/ledger/monotonic clock 與 003 的 teacherId/owner、逐檔 checksum migration、各老師獨立 Google OAuth。八項都可在本機示範，不要求公開部署，不接 AI API，不新增外部身分服務。

## Primary Blueprint

以根目錄 remaining-bonus 的組件圖、類別圖、時序圖及 PNG 為藍圖。新增 QuestionUnit/完整題組交易由 engine 管理；正式結果由單一 results-resolver 提供給 CSV、榜單、報告、回放與 Google export；timer 只向原 FIFO 排入 expire 命令。相似度計算由只處理文字的 compute Worker 執行，不寫 DB、不占 SQLite writer 或搶答 FIFO。

## Constitution Check

- 核心交叉驗收沿用已回報記錄；本輪八項的新共同範圍於 T001 確認，不假定 002 回報已涵蓋全部項目。
- 角色/階段與 F-13 持續強制；學生排名與回放只有結果階段；本組報告與匯出仍隔離。
- 依憲章 1.1.0 第 II/III/IV 條設計：可信伺服器到期、原收件與正式勝者分離、版本化安全寫回均符合。T003 改為核對既有修訂與設計，不再要求再次修憲；T001 新八項兩組共同確認仍是實作 gate，未冒充通過。
- Google 寫回仍為原格、RAW、讀回確認及他人改動即停止。遞補與改判只更新本機結果，實際 Google 寫入由老師另按寫回。
- 正常/邊界、角色、遷移、負載、人工證據及圖碼核對列在任務與 quickstart；未做不標完成。

## Structure

```text
specs/004-remaining-bonus/{spec,plan,research,data-model,quickstart,source-audit,tasks}.md
specs/004-remaining-bonus/contracts/http.md
apps/server/db/004-remaining-bonus.sql
apps/server/src/activity/{engine,units,results-resolver,deadline,clock,views}.ts
apps/server/src/exports/{csv,report}.ts
apps/server/src/analysis/{clusters,cluster-worker}.ts
apps/server/src/http/{bonus-routes,unit-routes,deadline-routes,session-routes,view-routes}.ts
apps/server/src/sheets/{export,export-route,verify-writeback}.ts
apps/web/src/teacher/{Prepare,Live,Results,Clusters,Replay}.tsx
apps/web/src/student/{Answer,Join,Results,Report}.tsx
apps/web/src/results/{Ranking,Replay}.tsx
apps/web/src/api/{request,useActivityView}.ts
tests/{fixtures/bonus,integration,load}/
```

## Design

1. 新增不可變 migration 004，保留 001/002/003 原檔及 checksum。活動增加 bonus_profile=base/extended，原有 mode 枚舉不增加第三值。新活動指定 extended，舊活動 default base。正式資料套用前以 SQLite 一致備份。
2. QuestionUnit 依 mainNo 與原表格順序組成，single 與 group 都由 unit 管理。question_round 新增可空 unit_id；以 WHERE status=open AND unit_id IS NULL 的唯一索引維持舊活動一題 open，另由 QuestionUnit 的唯一 open 索引限制新活動只有一個 unit open。同一 open unit 可有多個 open 子題，禁止跨 unit 混開。
3. 題組開放時快照/消耗優先資格一次，所有子題相同 openedAt/priorityUntil；整組提交完整驗證後在單 writer 交易配置連續 receiptSeq，建立所有答案/下注/判定與 batch receipt，任何錯誤整筆回滾。關閉整組後每子題依原最早收件者更新 streak，E-05 不追溯該紀錄。
4. results-resolver 在一致讀取交易由 receiptSeq 與 judgment 推導正式勝者。更早 pending 未清除則不宣布較晚正式勝者；已首收者判對時立即確定，後面 pending 不阻擋。result_revision 為非負整數、初始 0；每次實際 Judgment.status 轉換（首次 pending→correct/incorrect、改回 pending、非勝者、0 分下注均包含）在同一 writer 交易加 1，一次命令最多加 1。相同狀態 no-op 與成功 requestId 重播不增加；judgment、差額 ledger、結果版本與操作 receipt 原子提交。新提交及單位開關不增加此判定版本；完整快照另帶 activityRevision 與 unitRevision，不能只用 resultRevision 驗證整個畫面。
5. 寫回 lease 由伺服器產生 operationId、單調遞增 fence、leaseExpiresAt（60 秒，每 15 秒續租）；所有續租/完成/釋放/基線更新使用 operationId+fence 比較交換。取得鎖、固定 resultRevision/targetDigest/typed baseline 與逐格操作計畫同交易；每次外部變更前持久記錄 mutationIssued，Google I/O 不持 DB 長交易。鎖期間判分與新寫回回 409 EXPORT_IN_PROGRESS；不阻擋既有成功判分 receipt 重播、讀取或活動結束。未送出變更且可證明失敗才標 failed 並釋放；可能已送出的逾時/失聯/程序重啟標 unknown，保留判分與寫回屏障，租約到期不能解鎖或重送。Google 不支援本機 fence，取消/超時不代表遠端已停止；舊回應只能追加原 attempt 稽核，不能解除後續鎖或更新已確認基線。 unknown 復原只允許 owner 明確要求只讀查核，不自動重送：必須先有可信的舊變更已終止證據（例如確定的遠端回應），再讀回全部目標格及版面。全部等於預期可確認 success；全部等於操作前值可確認 failed；混合/第三方值維持 unknown。沒有終止證據時，即使一次讀回吻合也不能解除屏障；提示停止寫回並由人工協調表格復原，保留未解決狀態，不能宣稱租約能保證恢復。所有結案仍需當前 operationId+fence CAS，過期持有者不得自行結案。 目標只可為原 baseline 或上次成功讀回值；正式勝者失效時，明確寫回才將本系統舊值還原原型別 baseline（NULL 僅清單格），讀回確認，非目標格不動。
6. CSV 採 UTF-8 BOM/RFC4180/CRLF，防止文字欄公式注入；數字分數仍為數字。報告、榜單、回放一律用 resolver。新 profile 結果階段才讓活動學生看全組排行；舊 profile 保留學生僅本組分數。
7. 歸類正規化固定依序 NFKC → ECMAScript trim → 連續 Unicode White_Space 合為單一 ASCII 空格 → ASCII A–Z 轉小寫；長度及 Levenshtein 距離 d 都以 Unicode code points 計算。相似度為 1−d/max(lenA,lenB)，雙空為 1、單空為 0；門檻用整數 100×(maxLen−d)≥85×maxLen（含恰等於 0.85）。先完整精確分桶，再按正規文字 code-point 字典序排序，採 complete-link first-fit：候選桶與群內每桶皆達門檻才加入第一個符合的群，否則新建群；禁止傳遞連鎖合併。保留精確桶、原文與建議分開呈現，不改判分。 近似分析限該題全部提交數≤200 且每筆正規化後≤128 code points；任一超限，回全部精確桶與 approximateComplete=false、reason=too_many_answers/answer_too_long，不做抽樣或未定義分頁。全伺服器最多 1 執行+2 等待，滿載 503 ANALYSIS_BUSY 與 Retry-After: 1；等待上限 2 秒、開始執行後上限 2 秒，超時回完整精確桶及 queue_timeout/compute_timeout。計算逾時須終止並替換 Worker，不能僅 Promise.race 留背景工作。回應包含 snapshot 的 activityRevision/unitRevision/resultRevision 及 submissionRevision/currentSubmissionRevision/analysisVersion/stale、exactGroups、suggestedGroups、totalCount、approximateComplete、reason；只讀快照不混版。
8. 全場 durationSeconds=null 或 1–3600 整數，prepare 可改，開始時固定 deadlineAt。scheduler 以單一 250 ms 掃描器向 FIFO 排入到期命令，每活動去重，滿載重試。提交以完整到達時間驗證 deadline；既有截止前入列要求按 FIFO 處理。啟動前先處理已到期活動。expiry/manual-end 共用一個交易，關閉當前 unit 與各子題一次。
9. CSV 為第一個可獨立展示增量，接續題組→遞補→榜單/報告，答案歸類與回放讀取服務可在對應依賴完成後分別開發，最後整合整場期限。所有故事最後回歸 E-02/E-04/E-08 及舊活動。

## Test Strategy

單元/整合/UI 正常與邊界、有效老師/其他老師/同組雙端/他組矩陣、CSV 公式與中文、完整題組競爭、pending/改判/原格已變更、同分/負分、回放不變更資料、時鐘注入與重啟。保留舊 75 項基線；40 端 3 輪、80 端 160 次/秒 2×60 秒及截止/判分並行。真實 Google 寫回需本人授權與讀回還原；手機與投影無法由假資料代驗。

## Post-design Constitution Check

憲章版本 1.1.0：設計檢查通過 II/III/IV/V/VI；三圖與契約同步。治理條件 T001 仍未完成，T003 為設計核對，50 項任務均不因文件更新而勾選。無未決技術選型；unknown 遠端寫回是明確的安全停止狀態，非承諾自動恢復。

## 本輪文件驗證（2026-11-20）

- `setup-plan.ps1 -Json`：成功，feature=004-remaining-bonus；腳本回傳的是 feature 名稱，實際 `git branch --show-current` 為 main，未建立或切換分支。
- 文件核對腳本（Python 標準庫）：通過 50 個依序且不重複的任務 ID、全部未勾選、本 feature Markdown 相對連結存在、三份 PNG 檔頭有效；並搜尋確認已移除再次修憲與未定義分頁的舊敘述。
- PlantUML CLI：`java -Djava.awt.headless=true -jar plantuml-current.jar -charset UTF-8 "diagrams/remaining-bonus-*.puml"`，退出碼 0，三張 PNG 已更新並檢視。實際使用本機 Adoptium JDK 21 與暫存工具目錄內既有 jar。
- before_plan/after_plan：無 `.specify/extensions.yml`，無 hooks 可執行。
- 本輪未修改應用程式、未執行功能測試或負載測試；驗收指南列的是實作後應執行的命令，並非測試通過紀錄。

### U1：答案歸類提交版本與失效規則

- 新增 QuestionSubmissionVersion，主鍵 (activity_id,question_no)，submission_revision 為持久非負整數。新匯入題目從 0 開始；004 遷移對既有題目以已保存的有效 Submission 筆數初始化，不變更答案、時間、順位、分數或舊 profile 行為。
- 每題每新增一筆有效提交，在答案與成功 receipt 的同一 writer 交易將該題 submission_revision 加 1；題組成功時每個子題各加 1。無效要求、同組雙端落敗、成功重播及回滾不增加；判分、改判、開關題亦不增加。並發新增不可遺失加一，重啟保留版本。resultRevision 仍只表達判定變更，不能當作答案集合的版本。
- 歸類在同一 SQLite 讀取交易擷取題目所有答案及 submissionRevision，之後只把這份不可變快照交給 Worker。analysisVersion 固定為 cluster-v1；分析結果識別為 (teacherId,activityId,questionNo,submissionRevision,analysisVersion,match)。既有 activityRevision/unitRevision/resultRevision 僅為背景資訊，不能取代此識別；歸類輸出不混入判定/勝者等可變結果。
- 新提交成功即使該題舊分析快取失效，不因其他題或改判使純文字歸類失效；快取只在當前版本完全相符時可重用。無論命中快取與否均重新驗 owner/phase。HTTP 歸類及狀態回應採 Cache-Control: private, no-store，不支援條件式 304；伺服器若保留計算快取，依上述完整識別管理，全伺服器最多 32 筆、TTL 60 秒、LRU 淘汰，老師登出移除其項目。
- 回應前以新的只讀查核取得 currentSubmissionRevision，回傳 submissionRevision、currentSubmissionRevision、analysisVersion、stale；兩版本不同則 stale=true，仍只回原完整快照，不混加新答案、不宣稱最新、不把舊工作登記為當前快取。回應後才到達的新答案由老師 view 後續輪詢偵測；此規則不承諾網路傳送期間無新提交。
- 老師 view 只對有權查看的題目提供 submissionRevision；學生回應/ETag 不新增全組提交版本或計數，避免洩漏他組作答進度。UI 比較目前活動、題目、match、analysisVersion、已知最新 submissionRevision 及本地 request generation；切題、登出或新請求後的舊回應不得覆蓋新畫面。stale 或輪詢發現新版時，舊群集標示「答案已更新，請重新分析」，停止把它當作最新；由老師明確重新分析，不自動重試循環或繞過有界佇列。

U1 本輪核對：Python 文件一致性/連結/任務檢查通過，50 項仍未勾選；PlantUML CLI 退出碼 0，三張 PNG 重產。未修改應用程式，U1 功能/UI/並發測試尚未執行。憲章 1.1.0 II/III/V/VI 的隔離、原子提交、驗收及圖表義務保留，T001 共同確認仍待完成。
