# Data Model

## Activity extensions

- bonus_profile「僅 base 或 extended，既有活動預設 base，新活動明確指定 extended」。mode 保留 legacy/scoring-priority。
- duration_seconds「NULL 表示不計時，否則整數 1 至 3600」；deadline_at「開始前 NULL，開始時由伺服器固定，重整/重連不得重設」。
- result_revision 為非負整數、初始 0；每次實際 Judgment.status 轉換（首次 pending→correct/incorrect、改回 pending、非勝者、0 分下注均包含）在同一 writer 交易加 1，一次命令最多加 1。相同狀態 no-op 與成功 requestId 重播不增加；judgment、差額 ledger、結果版本與操作 receipt 原子提交。新提交及單位開關不增加此判定版本；完整快照另帶 activityRevision 與 unitRevision，不能只用 resultRevision 驗證整個畫面。
- Activity.revision 沿既有設定版本，timer expectedRevision 明確指此欄；unit expectedRevision 指 Unit.revision；判分 expectedRevision 沿 002 指 Judgment.revision。不得混用。
- export_lock 指向當前 VerifiedExport operationId/fence；fence 以活動持久計數遞增，unknown 時屏障不可空，不接受前端指定 owner。

## QuestionUnit and child rounds

- Unit 主鍵 activity_id/unit_id，kind「single 或 group」，main_no、ordinal「同活動唯一非負整數」，status「pending/open/closed」，revision「非負整數初始 0，開關各增加 1」。
- 「同活動最多一個 open unit」；子題 membership「每小題只屬一個 unit，單位有 1 至 20 個子題」，全表仍最多 500 小題。
- question_round.unit_id「既有列 NULL，新 extended 列必填」。舊 NULL 回合保持同活動最多一題 open，新回合只能在所屬 open unit 中同時 open。
- opened_at/priority_until 同一 unit 所有子題一致；資格快照「開題固定，只消耗一次」，關題按每子題更新 streak。

## BatchReceipt

- BatchReceipt 唯一鍵為 (activity_id,group_id,request_id)，另設 UNIQUE(activity_id,group_id,unit_id) 防二次提交；requestId 是 UUID，組別取自已授權 session。SHA-256 摘要使用 UTF-8 固定鍵 JSON，鍵序為 digestVersion=1、operation=batch-submit、activityId、groupId、unitId、answers；answers 依匯入 membership ordinal 排序，每筆鍵序 questionNo、answerText、wager。answerText 使用實際儲存的 ECMAScript trim 後文字，不套 NFKC/大小寫歸類；wager 嚴格整數不轉型。排除時間/cookie/token。完成授權與結構驗證後、階段/期限/版本檢查前查成功 receipt：同鍵同摘要回原成功回應（不分配新時間/順位），同鍵不同內容或 unit 回 409 IDEMPOTENCY_CONFLICT；新鍵重交同 unit 回 409 UNIT_ALREADY_SUBMITTED。不同活動或組可用同 UUID；失敗回滾不得留下成功 receipt。
- 保存 payload_digest、原始成功回應、batch_received_at、首個 receiptSeq。
- 「完整子題集合且不重複」，每答案 trim 後 1–512 Unicode code points，下注「整數 0/1/2/3」。
- 所有提交與 receipt 同交易，單次要求「最多 64 KiB」，任一子題錯誤「新增提交數 0」。未知欄位拒絕，同組不同內容重送不得覆蓋。

## ResolvedResult

以 activity/question 收件序與 judgment 推導，不變更原始資料。狀態「pending/correct/none」；winning_group_id「僅 correct 時非空」；result_revision 與快照一致。較早 pending 阻擋後來 correct；全錯或無答案 none。計分仍採原 ledger，不為勝者額外加分。

## VerifiedExport

VerifiedExport 保存 activity_id、operationId（唯一）、fence、leaseExpiresAt、resultRevision、targetDigest、各格原型別 baseline/操作前值/預期值/last_verified_values、mutationIssued、attempt 稽核及 status=pending/success/failed/unknown。不保存 OAuth 憑證或在 log 輸出答案。targetDigest 使用固定排序格位與型別值的版本化 SHA-256，null 與空字串不等同。

寫回 lease 由伺服器產生 operationId、單調遞增 fence、leaseExpiresAt（60 秒，每 15 秒續租）；所有續租/完成/釋放/基線更新使用 operationId+fence 比較交換。取得鎖、固定 resultRevision/targetDigest/typed baseline 與逐格操作計畫同交易；每次外部變更前持久記錄 mutationIssued，Google I/O 不持 DB 長交易。鎖期間判分與新寫回回 409 EXPORT_IN_PROGRESS；不阻擋既有成功判分 receipt 重播、讀取或活動結束。未送出變更且可證明失敗才標 failed 並釋放；可能已送出的逾時/失聯/程序重啟標 unknown，保留判分與寫回屏障，租約到期不能解鎖或重送。Google 不支援本機 fence，取消/超時不代表遠端已停止；舊回應只能追加原 attempt 稽核，不能解除後續鎖或更新已確認基線。

unknown 復原只允許 owner 明確要求只讀查核，不自動重送：必須先有可信的舊變更已終止證據（例如確定的遠端回應），再讀回全部目標格及版面。全部等於預期可確認 success；全部等於操作前值可確認 failed；混合/第三方值維持 unknown。沒有終止證據時，即使一次讀回吻合也不能解除屏障；提示停止寫回並由人工協調表格復原，保留未解決狀態，不能宣稱租約能保證恢復。所有結案仍需當前 operationId+fence CAS，過期持有者不得自行結案。

## Derived read models

- Ranking 按 totalScore 降冪，「同分競賽排名 1、1、3」，穩定顯示以組名/ID排序；pending 顯示暫定。
- GroupReport 綁 session group，正確答案只取 correct ResolvedResult，保存原先首收及正式勝者兩個可理解欄位。
- ReplayEvent 保存原 receiptSeq/receivedAt 與 unit openedAt，elapsedMs「可空；缺基準不捏造」，只於結果階段提供。
- 歸類正規化固定依序 NFKC → ECMAScript trim → 連續 Unicode White_Space 合為單一 ASCII 空格 → ASCII A–Z 轉小寫；長度及 Levenshtein 距離 d 都以 Unicode code points 計算。相似度為 1−d/max(lenA,lenB)，雙空為 1、單空為 0；門檻用整數 100×(maxLen−d)≥85×maxLen（含恰等於 0.85）。先完整精確分桶，再按正規文字 code-point 字典序排序，採 complete-link first-fit：候選桶與群內每桶皆達門檻才加入第一個符合的群，否則新建群；禁止傳遞連鎖合併。保留精確桶、原文與建議分開呈現，不改判分。
- 近似分析限該題全部提交數≤200 且每筆正規化後≤128 code points；任一超限，回全部精確桶與 approximateComplete=false、reason=too_many_answers/answer_too_long，不做抽樣或未定義分頁。全伺服器最多 1 執行+2 等待，滿載 503 ANALYSIS_BUSY 與 Retry-After: 1；等待上限 2 秒、開始執行後上限 2 秒，超時回完整精確桶及 queue_timeout/compute_timeout。計算逾時須終止並替換 Worker，不能僅 Promise.race 留背景工作。回應包含 snapshot 的 activityRevision/unitRevision/resultRevision 及 submissionRevision/currentSubmissionRevision/analysisVersion/stale、exactGroups、suggestedGroups、totalCount、approximateComplete、reason；只讀快照不混版。

既有 001/002/003 不修改，全部實體 DDL 與約束由新 004 遷移一次定稿，遷移成功後不可更改 checksum。

### U1：答案歸類提交版本與失效規則

- 新增 QuestionSubmissionVersion，主鍵 (activity_id,question_no)，submission_revision 為持久非負整數。新匯入題目從 0 開始；004 遷移對既有題目以已保存的有效 Submission 筆數初始化，不變更答案、時間、順位、分數或舊 profile 行為。
- 每題每新增一筆有效提交，在答案與成功 receipt 的同一 writer 交易將該題 submission_revision 加 1；題組成功時每個子題各加 1。無效要求、同組雙端落敗、成功重播及回滾不增加；判分、改判、開關題亦不增加。並發新增不可遺失加一，重啟保留版本。resultRevision 仍只表達判定變更，不能當作答案集合的版本。
- 歸類在同一 SQLite 讀取交易擷取題目所有答案及 submissionRevision，之後只把這份不可變快照交給 Worker。analysisVersion 固定為 cluster-v1；分析結果識別為 (teacherId,activityId,questionNo,submissionRevision,analysisVersion,match)。既有 activityRevision/unitRevision/resultRevision 僅為背景資訊，不能取代此識別；歸類輸出不混入判定/勝者等可變結果。
- 新提交成功即使該題舊分析快取失效，不因其他題或改判使純文字歸類失效；快取只在當前版本完全相符時可重用。無論命中快取與否均重新驗 owner/phase。HTTP 歸類及狀態回應採 Cache-Control: private, no-store，不支援條件式 304；伺服器若保留計算快取，依上述完整識別管理，全伺服器最多 32 筆、TTL 60 秒、LRU 淘汰，老師登出移除其項目。
- 回應前以新的只讀查核取得 currentSubmissionRevision，回傳 submissionRevision、currentSubmissionRevision、analysisVersion、stale；兩版本不同則 stale=true，仍只回原完整快照，不混加新答案、不宣稱最新、不把舊工作登記為當前快取。回應後才到達的新答案由老師 view 後續輪詢偵測；此規則不承諾網路傳送期間無新提交。
- 老師 view 只對有權查看的題目提供 submissionRevision；學生回應/ETag 不新增全組提交版本或計數，避免洩漏他組作答進度。UI 比較目前活動、題目、match、analysisVersion、已知最新 submissionRevision 及本地 request generation；切題、登出或新請求後的舊回應不得覆蓋新畫面。stale 或輪詢發現新版時，舊群集標示「答案已更新，請重新分析」，停止把它當作最新；由老師明確重新分析，不自動重試循環或繞過有界佇列。
# 2026-11-21 整合補充（無新增 migration）

`operation_receipt` 新活動的 `create-intent` 保存初始 `{profile,durationSeconds}`；timer 命令保存含 durationSeconds／expectedRevision 的摘要與原回應。重送不重套後續已修改設定。`verified_export_cell.before_json` 在發出第一個 Google 變更前，保存本次讀回且通過基準／上次值驗證的實際值；復原以實際操作前值判定，不混同 baseline。extended-view 在單 writer 讀交易投影既有實體，不新增資料表；DB Worker 保留雲端 `{path,exclusive}` 介面。所有既有 migration／checksum 原樣保留。
