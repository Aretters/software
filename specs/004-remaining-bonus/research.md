# Research Decisions

本輪研究依本地程式、Word 功能表、002/003 設計與使用者三項明確回答，不宣稱已做程式測試。

| Decision | Rationale | Alternatives considered |
| --- | --- | --- |
| 新活動 bonus_profile=extended，保留原 mode | 不破壞已有 legacy/scoring-priority 的 CHECK 約束或已發布 migration | 直接改 002 SQL 會造成 checksum 不符；全體舊活動改規則會改寫歷史 |
| unit 管理題組，子題仍有 wager/judgment | 滿足同時提交並保留原每子題分數及保底 | 每子題獨立送不符合 E-09；整組一個 wager 不符使用者回答 |
| 原收件序保存、正式勝者另由老師判對推導 | E-05 會改結果但不能竄改收件紀錄；依憲章 1.1.0 III | 直接重排 receiptSeq 破壞回放、保底與可追溯性 |
| 更早 pending 阻擋較晚 correct 正式寫回 | 未判定不等於答錯，避免錯誤跳過較早可能答對者 | 一律跳過 pending 會在老師判分先後不同時產生錯誤遞補 |
| 一個 resolver 與結果版本 | CSV/報告/排行/回放/寫回一致，改判後不互相矛盾 | 每個端點各自用 MIN(receiptSeq) 或 SUM 容易漏改 |
| 明確按鈕觸發 Google，保存上次讀回確認值 | 安全處理改判後重寫，避免蓋掉老師或他人直接編輯 | 判分即自動寫 Google 增加延遲與非預期外部寫入 |
| 整場持久 deadline 加原 FIFO expire | 重連不重開、重啟可恢復、滿載也拒收逾時資料 | 只靠前端倒數可被繞過，單純 setTimeout 無法重啟恢復 |
| 排名只在結果階段公開 | 完成 E-10 同時保留 F-13 作答中隔離 | 公開即時排行會洩漏他組進度 |
| 有界字串分析 Worker | 不接 AI，不使昂貴近似比對拖垮主執行緒/SQLite writer | 無界 O(n²) 比較可能導致搶答延遲；相近答案自動判分不可靠 |

憲章已為 1.1.0；T003 核對一致性，T001 新共同範圍仍是實作 gate，非技術方案未知。其餘具體預設詳 spec/data-model，實作不可臨時另選不同規則。

## 2026-11-20 四項決策

### 結果版本

- Decision: result_revision 為非負整數、初始 0；每次實際 Judgment.status 轉換（首次 pending→correct/incorrect、改回 pending、非勝者、0 分下注均包含）在同一 writer 交易加 1，一次命令最多加 1。相同狀態 no-op 與成功 requestId 重播不增加；judgment、差額 ledger、結果版本與操作 receipt 原子提交。新提交及單位開關不增加此判定版本；完整快照另帶 activityRevision 與 unitRevision，不能只用 resultRevision 驗證整個畫面。
- Rationale: 非勝者與零下注仍會影響報告/暫定狀態。
- Alternatives considered: 只在勝者改變加版會漏掉可見結果。

### 題組防重

- Decision: BatchReceipt 唯一鍵為 (activity_id,group_id,request_id)，另設 UNIQUE(activity_id,group_id,unit_id) 防二次提交；requestId 是 UUID，組別取自已授權 session。SHA-256 摘要使用 UTF-8 固定鍵 JSON，鍵序為 digestVersion=1、operation=batch-submit、activityId、groupId、unitId、answers；answers 依匯入 membership ordinal 排序，每筆鍵序 questionNo、answerText、wager。answerText 使用實際儲存的 ECMAScript trim 後文字，不套 NFKC/大小寫歸類；wager 嚴格整數不轉型。排除時間/cookie/token。完成授權與結構驗證後、階段/期限/版本檢查前查成功 receipt：同鍵同摘要回原成功回應（不分配新時間/順位），同鍵不同內容或 unit 回 409 IDEMPOTENCY_CONFLICT；新鍵重交同 unit 回 409 UNIT_ALREADY_SUBMITTED。不同活動或組可用同 UUID；失敗回滾不得留下成功 receipt。
- Rationale: 同組跨 unit 重用 ID 不得誤回成功，成功重試不受截止影響。
- Alternatives considered: 只以 unit 唯一不能判斷不同意圖；原陣列順序 hash 會誤拒同意圖。

### 寫回鎖

- Decision: 寫回 lease 由伺服器產生 operationId、單調遞增 fence、leaseExpiresAt（60 秒，每 15 秒續租）；所有續租/完成/釋放/基線更新使用 operationId+fence 比較交換。取得鎖、固定 resultRevision/targetDigest/typed baseline 與逐格操作計畫同交易；每次外部變更前持久記錄 mutationIssued，Google I/O 不持 DB 長交易。鎖期間判分與新寫回回 409 EXPORT_IN_PROGRESS；不阻擋既有成功判分 receipt 重播、讀取或活動結束。未送出變更且可證明失敗才標 failed 並釋放；可能已送出的逾時/失聯/程序重啟標 unknown，保留判分與寫回屏障，租約到期不能解鎖或重送。Google 不支援本機 fence，取消/超時不代表遠端已停止；舊回應只能追加原 attempt 稽核，不能解除後續鎖或更新已確認基線。 unknown 復原只允許 owner 明確要求只讀查核，不自動重送：必須先有可信的舊變更已終止證據（例如確定的遠端回應），再讀回全部目標格及版面。全部等於預期可確認 success；全部等於操作前值可確認 failed；混合/第三方值維持 unknown。沒有終止證據時，即使一次讀回吻合也不能解除屏障；提示停止寫回並由人工協調表格復原，保留未解決狀態，不能宣稱租約能保證恢復。所有結案仍需當前 operationId+fence CAS，過期持有者不得自行結案。
- Rationale: 本機租約不能 fence Google 遠端變更。
- Alternatives considered: 租約逾期解鎖或讀一次即重寫會被舊請求覆蓋。

### 答案歸類

- Decision: 歸類正規化固定依序 NFKC → ECMAScript trim → 連續 Unicode White_Space 合為單一 ASCII 空格 → ASCII A–Z 轉小寫；長度及 Levenshtein 距離 d 都以 Unicode code points 計算。相似度為 1−d/max(lenA,lenB)，雙空為 1、單空為 0；門檻用整數 100×(maxLen−d)≥85×maxLen（含恰等於 0.85）。先完整精確分桶，再按正規文字 code-point 字典序排序，採 complete-link first-fit：候選桶與群內每桶皆達門檻才加入第一個符合的群，否則新建群；禁止傳遞連鎖合併。保留精確桶、原文與建議分開呈現，不改判分。 近似分析限該題全部提交數≤200 且每筆正規化後≤128 code points；任一超限，回全部精確桶與 approximateComplete=false、reason=too_many_answers/answer_too_long，不做抽樣或未定義分頁。全伺服器最多 1 執行+2 等待，滿載 503 ANALYSIS_BUSY 與 Retry-After: 1；等待上限 2 秒、開始執行後上限 2 秒，超時回完整精確桶及 queue_timeout/compute_timeout。計算逾時須終止並替換 Worker，不能僅 Promise.race 留背景工作。回應包含 snapshot 的 activityRevision/unitRevision/resultRevision、exactGroups、suggestedGroups、totalCount、approximateComplete、reason；只讀快照不混版。
- Rationale: 結果可重現且群內兩兩相似，分析資源受控。
- Alternatives considered: connected-components 有連鎖誤併；代表值比對不能保證群內相似；未定義分頁會隱藏漏算。


### U1：分析快照版本

- Decision: 採每題持久 submissionRevision，成功新增答案同交易加一；快照讀取版本與答案，回應前重新查核是否 stale，老師明確重新分析。完整契約見 data-model.md 的 U1。
- Rationale: 相同設定/回合/判定版本仍可能有不同答案集合；獨立版本使並發、快取、重啟及 UI 回應亂序均可驗證，同時不向學生公開他組進度。
- Alternatives considered: 只用 resultRevision 會漏掉新增；用所有題目共用版本會使無關題失效；每次整份內容 hash 成本較高且無直接單調新舊順序；遇更新自動無限重算會增加負載。
