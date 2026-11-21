# HTTP 與畫面契約

本期設計，尚未實作。沿用兩入口、owner、HttpOnly role cookie、Host/Origin、通用 4 KiB 與 400/401/403/404/409/429/503 安全錯誤；唯題組 batch 限 64 KiB。所有 ID、query、body 欄位白名單驗證，未知欄位拒絕；未登入 401、其他老師活動 404、學生跨活動/跨組 403、階段/版本衝突 409。

| 介面 | 輸入 | 成功/限制 |
| --- | --- | --- |
| GET /teacher/activities/:id/results.csv | session | ended，UTF-8 BOM RFC4180，Content-Disposition 安全檔名，包含各組/題號/原順位/正式勝者/下注/分數 |
| POST /teacher/activities/:id/units/open 或 close | unitId,requestId UUID,expectedRevision | FIFO + 單 writer 開關整組，回 unit 狀態與統一 deadline/priorityUntil |
| POST /student/activities/:id/batches | unitId,requestId,answers:[questionNo,answerText,wager] | 精確 1–20 子題，64 KiB，全成功或全拒絕；組別只從 cookie |
| PUT /teacher/activities/:id/judgments | 沿用 002 body | closed 子題判分，更新 resultRevision；正在寫回鎖定時 409，重播不重算 |
| GET /teacher/activities/:id/resolved-results | session | 一致版本，originalFirst 與 pending/correct/none 的正式結果 |
| GET /student/activities/:id/ranking | 綁定活動 | 只 results，名次/組名/分數與暫定狀態，無他組原始提交 |
| GET /teacher/activities/:id/ranking | owner | results，全組榜單同一 resolver |
| GET /student/activities/:id/report 或 report.csv | cookie，不接受 groupId | results，只本組，正確答案取正式已判對答案 |
| GET /teacher/activities/:id/groups/:groupId/report 或 report.csv | owner | results，自有活動組別 |
| GET /teacher/activities/:id/clusters | questionNo,match=exact 或 similar | owner，answer/results，保留原文與群集，超限/近似未完成明確提示 |
| GET /teacher/activities/:id/replay | questionNo | results，收件時間與正式勝者，無變更 |
| GET /student/activities/:id/replay | questionNo,綁定活動 | results，只回放必要組名/時刻/勝者，不提供他組完整原始答案 |
| PUT /teacher/activities/:id/timer | durationSeconds=null 或整數1..3600,requestId,expectedRevision | prepare 才可修改，開始後 deadline 固定 |
| POST /teacher/activities | 沿用 name/requestId，可選 durationSeconds | 新 profile=extended，mode=scoring-priority 不變；開始時才設定 deadlineAt |
| GET /teacher 或 student/activities/:id/view | 原會話 | profile/unit/deadlineAt/resultRevision；學生他組資料仍按 phase 過濾；X-Server-Time 含304，不加入ETag |

extended 內 single submit 只可用於單題 unit；題組子題個別提交一律拒絕並提示整組送出。base profile 既有端點行為維持，不把舊活動改規則。

CSV 文字欄若開頭空白/控制字元後為 =、+、-、@，先以單引號處理並按 RFC4180 quote；負數數字分數維持數字。原始答案仍保存在 DB，不因下載逃逸而改寫。

Google 寫回沿原 POST export 按鈕，結果快照與 resultRevision/已確認目標值綁定；較早 pending 或沒有正式正確答案的題不填造答案；若先前已成功寫過現已失效的勝者答案，老師重新寫回須確認仍等於上次讀回值後回復原 baseline，NULL 只 clear 該格，其他原型別 RAW 還原。對應/版面/目標值非預期時停止，unknown 先讀回查核。

## UI

老師準備可選整場秒數，開始後顯示同一截止時間；題組一次開關，學生表單同時顯示該組完整子題及各自下注，一次確認。老師可在結果頁下載CSV、看遞補依據、排行、回放與本組報告；歸類僅建議，沒有自動判分。學生結果頁可看排行、回放及本組報告/下載；作答階段不顯示他組資料。所有操作處理中防雙擊，重試沿同 requestId，失敗保留合法非機敏輸入。

## 版本與防重的精確契約

result_revision 為非負整數、初始 0；每次實際 Judgment.status 轉換（首次 pending→correct/incorrect、改回 pending、非勝者、0 分下注均包含）在同一 writer 交易加 1，一次命令最多加 1。相同狀態 no-op 與成功 requestId 重播不增加；judgment、差額 ledger、結果版本與操作 receipt 原子提交。新提交及單位開關不增加此判定版本；完整快照另帶 activityRevision 與 unitRevision，不能只用 resultRevision 驗證整個畫面。

unit open/close 的 expectedRevision 指 Unit.revision；timer 指 Activity.revision（prepare 設定變更後遞增）；judgments 沿 002 指 Judgment.revision。老師 view 提供 activityRevision 與 unitRevision；學生 view 不增加無關的全活動設定版本訊息。完整結果下載/讀取附同一快照版本組；成功 receipt 重播在授權後優先於可變 phase/revision/lease 檢查。

BatchReceipt 唯一鍵為 (activity_id,group_id,request_id)，另設 UNIQUE(activity_id,group_id,unit_id) 防二次提交；requestId 是 UUID，組別取自已授權 session。SHA-256 摘要使用 UTF-8 固定鍵 JSON，鍵序為 digestVersion=1、operation=batch-submit、activityId、groupId、unitId、answers；answers 依匯入 membership ordinal 排序，每筆鍵序 questionNo、answerText、wager。answerText 使用實際儲存的 ECMAScript trim 後文字，不套 NFKC/大小寫歸類；wager 嚴格整數不轉型。排除時間/cookie/token。完成授權與結構驗證後、階段/期限/版本檢查前查成功 receipt：同鍵同摘要回原成功回應（不分配新時間/順位），同鍵不同內容或 unit 回 409 IDEMPOTENCY_CONFLICT；新鍵重交同 unit 回 409 UNIT_ALREADY_SUBMITTED。不同活動或組可用同 UUID；失敗回滾不得留下成功 receipt。

## Google 寫回與復原

寫回 lease 由伺服器產生 operationId、單調遞增 fence、leaseExpiresAt（60 秒，每 15 秒續租）；所有續租/完成/釋放/基線更新使用 operationId+fence 比較交換。取得鎖、固定 resultRevision/targetDigest/typed baseline 與逐格操作計畫同交易；每次外部變更前持久記錄 mutationIssued，Google I/O 不持 DB 長交易。鎖期間判分與新寫回回 409 EXPORT_IN_PROGRESS；不阻擋既有成功判分 receipt 重播、讀取或活動結束。未送出變更且可證明失敗才標 failed 並釋放；可能已送出的逾時/失聯/程序重啟標 unknown，保留判分與寫回屏障，租約到期不能解鎖或重送。Google 不支援本機 fence，取消/超時不代表遠端已停止；舊回應只能追加原 attempt 稽核，不能解除後續鎖或更新已確認基線。

unknown 復原只允許 owner 明確要求只讀查核，不自動重送：必須先有可信的舊變更已終止證據（例如確定的遠端回應），再讀回全部目標格及版面。全部等於預期可確認 success；全部等於操作前值可確認 failed；混合/第三方值維持 unknown。沒有終止證據時，即使一次讀回吻合也不能解除屏障；提示停止寫回並由人工協調表格復原，保留未解決狀態，不能宣稱租約能保證恢復。所有結案仍需當前 operationId+fence CAS，過期持有者不得自行結案。

沿既有 POST export 增加 expectedResultRevision 與 requestId；新操作版本不符回 409 RESULT_REVISION_CONFLICT，同鍵不同計畫回 409 IDEMPOTENCY_CONFLICT，成功同鍵回原回應。GET /teacher/activities/:id/export-status 回操作識別/狀態/安全提示，不回 OAuth 或完整答案。POST /teacher/activities/:id/export-recovery 接 operationId、requestId，owner/results，僅查核不重送；回 success/failed/unknown 與阻擋原因。未知寫回回 409 EXPORT_UNKNOWN，UI 顯示需查核及不能再次寫回。

## 歸類的精確契約

歸類正規化固定依序 NFKC → ECMAScript trim → 連續 Unicode White_Space 合為單一 ASCII 空格 → ASCII A–Z 轉小寫；長度及 Levenshtein 距離 d 都以 Unicode code points 計算。相似度為 1−d/max(lenA,lenB)，雙空為 1、單空為 0；門檻用整數 100×(maxLen−d)≥85×maxLen（含恰等於 0.85）。先完整精確分桶，再按正規文字 code-point 字典序排序，採 complete-link first-fit：候選桶與群內每桶皆達門檻才加入第一個符合的群，否則新建群；禁止傳遞連鎖合併。保留精確桶、原文與建議分開呈現，不改判分。

近似分析限該題全部提交數≤200 且每筆正規化後≤128 code points；任一超限，回全部精確桶與 approximateComplete=false、reason=too_many_answers/answer_too_long，不做抽樣或未定義分頁。全伺服器最多 1 執行+2 等待，滿載 503 ANALYSIS_BUSY 與 Retry-After: 1；等待上限 2 秒、開始執行後上限 2 秒，超時回完整精確桶及 queue_timeout/compute_timeout。計算逾時須終止並替換 Worker，不能僅 Promise.race 留背景工作。回應包含 snapshot 的 activityRevision/unitRevision/resultRevision 及 submissionRevision/currentSubmissionRevision/analysisVersion/stale、exactGroups、suggestedGroups、totalCount、approximateComplete、reason；只讀快照不混版。

### U1：答案歸類提交版本與失效規則

- 新增 QuestionSubmissionVersion，主鍵 (activity_id,question_no)，submission_revision 為持久非負整數。新匯入題目從 0 開始；004 遷移對既有題目以已保存的有效 Submission 筆數初始化，不變更答案、時間、順位、分數或舊 profile 行為。
- 每題每新增一筆有效提交，在答案與成功 receipt 的同一 writer 交易將該題 submission_revision 加 1；題組成功時每個子題各加 1。無效要求、同組雙端落敗、成功重播及回滾不增加；判分、改判、開關題亦不增加。並發新增不可遺失加一，重啟保留版本。resultRevision 仍只表達判定變更，不能當作答案集合的版本。
- 歸類在同一 SQLite 讀取交易擷取題目所有答案及 submissionRevision，之後只把這份不可變快照交給 Worker。analysisVersion 固定為 cluster-v1；分析結果識別為 (teacherId,activityId,questionNo,submissionRevision,analysisVersion,match)。既有 activityRevision/unitRevision/resultRevision 僅為背景資訊，不能取代此識別；歸類輸出不混入判定/勝者等可變結果。
- 新提交成功即使該題舊分析快取失效，不因其他題或改判使純文字歸類失效；快取只在當前版本完全相符時可重用。無論命中快取與否均重新驗 owner/phase。HTTP 歸類及狀態回應採 Cache-Control: private, no-store，不支援條件式 304；伺服器若保留計算快取，依上述完整識別管理，全伺服器最多 32 筆、TTL 60 秒、LRU 淘汰，老師登出移除其項目。
- 回應前以新的只讀查核取得 currentSubmissionRevision，回傳 submissionRevision、currentSubmissionRevision、analysisVersion、stale；兩版本不同則 stale=true，仍只回原完整快照，不混加新答案、不宣稱最新、不把舊工作登記為當前快取。回應後才到達的新答案由老師 view 後續輪詢偵測；此規則不承諾網路傳送期間無新提交。
- 老師 view 只對有權查看的題目提供 submissionRevision；學生回應/ETag 不新增全組提交版本或計數，避免洩漏他組作答進度。UI 比較目前活動、題目、match、analysisVersion、已知最新 submissionRevision 及本地 request generation；切題、登出或新請求後的舊回應不得覆蓋新畫面。stale 或輪詢發現新版時，舊群集標示「答案已更新，請重新分析」，停止把它當作最新；由老師明確重新分析，不自動重試循環或繞過有界佇列。

GET /teacher/activities/:id/clusters 沿用 questionNo 與 match，不接受前端指定 submissionRevision 或 teacherId；revision 由伺服器快照產生。成功及降級回應均攜帶 U1 版本欄位，stale 與 approximateComplete 相互獨立（舊快照可以完整，最新快照也可能因容量降級）。學生 view 不包含此欄位。對 base 活動只新增老師分析所需內部版本追蹤，不改既有學生回應與提交規則。
# 2026-11-21 合併後契約增補

- `POST /teacher/activities` 保留 `name`、UUID `requestId`、可選 `profile: base|extended`，新增可選 `durationSeconds: null|1..3600` 整數。base 不可指定非 null 計時。新建初始 profile／時限意圖固定保存；相同 UUID 不同意圖回 409，重試不覆蓋之後已修改的時限。
- `PUT /teacher/activities/:id/timer` 僅接受 `durationSeconds`、非負整數 `expectedRevision`、UUID `requestId`。owner／prepare／extended 驗證後，經活動共用 FIFO 與單 writer 交易處理；同意圖重播回原回應，異意圖同 UUID 回 REQUEST_CONFLICT，舊版本新 UUID 回 VERSION_CONFLICT。前端保存重試 UUID，不以本機時間決定結束。
- 老師 extended view 新增 `activityRevision`、`exportStatus`、`exportOperationId`；學生作答中不得取得跨組提交版本或寫回操作識別。總分／判定／正式結果及版本由單一 DB 快照產生。
- 題組歸類回應新增 `unitRevision`，不取代 `submissionRevision`。結果前端核對回傳 resultRevision；舊版本結果不覆蓋較新畫面。
- 雲端／本機使用同一業務契約；保留 005 Web OAuth callback、authorizeGoogle 導向以及 HTTPS 同源入口。
