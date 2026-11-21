# 本機備份與合併後 main 比對

日期：2026-11-21。基準 main 為 `b09aa951409716818e39716917ebab16812ab916`；備份為 `stash@{0}`（backup-before-main-update），來源基準是 `353b5de`。本次只讀取 Git 物件、原始碼與差異並建立本報告，沒有 apply／pop／drop stash、修改程式、提交或推送，沒有寫入 `sesson.log`。

## 結論

備份不是可以整份還原的更新包。main 已有朋友的 Azure／Web OAuth 及部分加分補完；備份另有後續一致性、防重、寫回查核、測試及文件修正。適當做法是以 main 為基礎，選取備份中尚缺的修正，再調整為同時支援雲端與本機。以下「保留」表示建議整合，不代表本次已整合或驗收。

## 一、main 已有，不需重複搬回

| 項目 | 比對結果 | 處理建議 |
|---|---|---|
| 新活動預設 extended | 兩版都有 | 保留 main 的 BonusProfile／建立回應相容性 |
| 整場倒數與到期排程 | 兩版都有，但檔案分工不同；main 的 scheduler 在 deadline-scheduler.ts，備份放 deadline.ts | 沿用 main 的 scheduler，只補設定防重等差異 |
| 師生倒數顯示 | main 已有 Countdown.tsx；備份另有 ActivityClock.tsx | 不新增第二套時計，補進現有元件與呼叫端 |
| 老師答案歸類畫面 | 兩版都有，main 已有切題舊回應保護與 stale 提示 | 保留 main 畫面，核對缺少的版本資訊及測試，不整檔換回 |
| 原首收／正式勝者 resolver | 兩版都有 | 保留共用規則，只補讀取一致性及顯示語意 |
| 舊午餐作業刪除 | main 已刪除，備份也包含相同目的的刪除 | 不需再套用，更不需恢復舊作業 |
| Azure 與部署三圖 | main 有，備份建立時沒有完整部署版本 | 以 main 為準 |

## 二、備份仍值得整合的修正

| 優先順序 | 修改 | main 與備份的實際差距 | 整合方式與驗證重點 |
|---|---|---|---|
| 高 | extended 畫面一致讀取 | main 一般 view 與 results-snapshot 分開取得；備份新增 extended-view.ts 在單一 DB 交易建立結果、總分、判定、版本與寫回狀態 | 新增該 operation，但保留 main 的 DB 啟動介面；測並發改判／提交，且學生不能看到其他組資料 |
| 高 | DB Worker 串接 | 備份 worker.ts 新增 extended-view 與 unitRevision，但同時回到舊 workerData string | 只取 operation／版本新增部分，不能整檔還原 |
| 高 | 未知寫回查核 UI | main 有 recovery API，但老師結果畫面只有待查核訊息；備份提供 exportStatus、operationId、查核按鈕及改判停用提示 | 連同 view 欄位、Results／ScoringControls 整合；保留 authorizeGoogle 雲端授權流程 |
| 高 | 寫回前實值紀錄 | 備份 managed-export 呼叫 export-before，export-state 將寫入前讀到的格值存入 before_json；main 尚無此步驟 | 兩檔一起補，測基準值／上次寫入值與實際寫入前值不同的恢復判定 |
| 高 | lease 到期處理 | 備份狀態讀取時，已送出修改者轉 unknown；未送出者 failed 並解除鎖；main 缺這段當次狀態整理 | 保留未明遠端操作的屏障；不能以到期推論遠端已停止 |
| 高 | 空題活動拒絕開始 | 備份 start 多查是否有 question；main 的 extended start 沒有同段條件 | 補正常／無題的 API 測試 |
| 中 | 倒數設定防重／版本衝突 | main PUT timer 只有 durationSeconds；備份加入 expectedRevision、requestId、操作收據並經 FIFO／owner 檢查 | 端點、writer timer operation、前端表單與測試一起變更；不能只搬前端 |
| 中 | 建立時倒數與建立意圖防重 | main create 的第 5 參數為 profile；備份第 5 參數改為 durationSeconds，保存初始時限意圖 | 重新設計相容參數或 options，保留 profile 與回應；不同建立意圖同 UUID 應衝突 |
| 中 | 舊單題開關 API 相容 | 備份 extended round-open／close 只容許 single unit 並轉到 unit 操作，題組仍要求批次 | 測單題相容、題組不能繞過批次限制 |
| 中 | base 判分結果版本 | main 只在 extended 增加 result_revision；備份任何實際判分狀態變化都加一 | 確認舊活動相容契約；測 0 下注、非勝者、無變更與重放 |
| 中 | 結果前端版本核對 | 備份 useResult 比對回傳 resultRevision，避免不同版本排行／報告直接顯示；main 尚無 | 配合輪詢重抓，不只顯示永久錯誤；測新舊回應競爭 |
| 中 | 到期後表單停用 | main 顯示倒數，但 BatchAnswer 不收 deadlineAt；備份傳入期限並停用送答 | 沿用 main serverClock／Countdown 校時，伺服器仍為最終截止判定 |
| 中 | 正式結果文字 | main 學生結果空勝者顯示「無作答」；備份分開顯示原首收、待確認、無已確認正確答案 | 解決有答案卻未判定／全錯時誤導；更新 Join 與老師呼叫端 |
| 中 | 答案歸類 unitRevision | 備份 cluster-snapshot／HTTP 回應額外帶 unitRevision | worker 與 API 一起補，不以改判版本取代 submissionRevision |
| 中 | 歸類 Worker 提早退出 | 備份加 exit fallback 與可注入 worker URL；main 只有 message／error 與逾時 | 保留容量界限，加入掛住／退出 Worker 測試 |
| 中 | 題組端點邊界與收件時間 | 備份提早擷取 serverNow，超長答案明確 413；main 部分檢查較後 | 保持完整請求到達時刻語意及 FIFO；測 512／513 字與截止邊界 |
| 低 | 報告參考答案再核對 | 備份額外要求 winner.status===correct 才回傳正確答案 | 防禦性補強，測 base／extended 不把未判定答案當標準答案 |
| 低 | CSV／結果標頭 | 備份補部分 nosniff | 核對全域與路由標頭，保留防快取與安全下載 |

## 三、不可整檔恢復：會破壞朋友部署功能

| 檔案／範圍 | 整份還原的風險 | 正確處理 |
|---|---|---|
| apps/server/src/main.ts | 備份回到本機雙入口組裝，沒有 main 的 readDeployment、createCloudEntry、Web OAuth flow／callback 與 cloud exclusive 選項 | 保留 main，僅增加必要 operation／路由參數 |
| apps/server/src/db/worker.ts | main writer 傳 `{path, exclusive}`；備份直接 `new Database(workerData as string)`，與新介面不相容，也遺失雲端 exclusive 設定 | 保留 main 解包／pragma，只新增 extended-view 分支 |
| apps/web/src/teacher/Results.tsx | 備份直接 POST authorize；main 使用 authorizeGoogle 處理雲端導向。整檔還原會失去雲端授權體驗 | 在 main 上加查核 UI 與狀態，不替換授權函式 |
| apps/web/src/teacher/Prepare.tsx | 同時涉及新倒數表單與雲端授權 | 人工合併；保留 Web OAuth，再補版本化設定 |
| apps/server/src/activity/prepare.ts／http/prepare-routes.ts | profile 參數／白名單與 duration 參數／白名單兩套契約衝突 | 兼容兩種功能；先訂 options／HTTP 契約再改呼叫者 |
| deadline.ts／deadline-routes.ts | 同名檔案不同責任、export 與函式簽名 | 保留 scheduler 檔案分工，再整合設定交易及 FIFO |
| Clusters.tsx／answer-clusters-view.test.tsx | 兩邊都有不同實作／測試，不能只用同名判定重複或直接覆蓋 | 比對案例後補缺口，保留 main 已有 generation 與 stale 保護 |

`git diff HEAD stash@{0}` 也會顯示備份沒有 Web OAuth／部署檔案；這是版本差距，不代表 stash apply 必然刪除所有未修改的新檔案。真正必須防止的是上述已修改共用檔案的衝突與不相容介面。不能用快照整體覆蓋，也不應無檢查就 pop。

## 四、測試、文件與圖表

| 範圍 | 備份內容 | 建議 |
|---|---|---|
| API 整合測試 | bonus-read-flow、bonus-writeback-http、bonus-regression、cluster-flow、cluster-capacity、deadline-flow 等新檔 | 值得搬入，調整 cloud／local 介面、profile 及新 timer 契約後再跑 |
| 畫面測試 | bonus-results-view、fallback-view 等；另有同名倒數／歸類測試 | 保留有效案例；同名測試先做案例合併 |
| fixtures | bonus/app.ts、hanging-worker.ts | 配合新測試，不能只搬測試不搬 fixtures |
| 原有案例增補 | batch-submission、bonus-access、csv-flow | 納入完整題組、角色與回應標頭驗證 |
| 壓力測試 | run／overload／classroom 擴充 extended 情境 | 保留測試意圖；改成同時涵蓋 main 部署模式，重新執行才報新數據 |
| Sheets 驗收工具 | verify-writeback 改走判錯首組、判對遞補、正式結果寫回、讀回／還原 | 配合新 profile 與路由更新；真實 Google 驗收另行操作，不能用歷史結果代替 |
| 憲章 | 備份 1.1.1 將原則 VI 整理成指定四階段格式；main 是 1.1.0 | 保留使用者格式要求，但不要重新加入 main 已移除的暫存 Sync Impact Report |
| 004 規格／任務／驗收 | 備份包含後續實作紀錄、48／50 勾選與待人工驗收 | 逐項對整合後實際程式與測試重核，不能把整份勾選狀態套到 main |
| 004 PlantUML 與 PNG | 描述後續 extended-view／查核／倒數實作 | 等整合決定後同時更新 PUML 與 PNG；保留 main 的 005 雲端三圖 |
| 兩份比較報告 | 在 stash 的未追蹤檔案 parent 中 | 可另恢復作歷史文件；不是應用程式功能 |

## 實際檢查與限制

本次使用 `git status --short`、`git rev-parse HEAD`、`git stash list`、`git diff HEAD 'stash@{0}' -- <指定檔案>`、`git diff 'stash@{0}^1' 'stash@{0}' -- <指定檔案>`、`git ls-tree -r --name-only 'stash@{0}^3'`、`git show 'stash@{0}^3:<指定路徑>'` 讀取追蹤與未追蹤備份。沒有讀取機密環境變數、憑證或正式資料庫。

main 的 149 測試、前後端型別與建置在前一輪已實際通過；本次未改程式，因此沒有重複執行。這些結果不代表尚未整合的組合已通過。舊備份曾通過的 141 測試也不能直接與 main 的 149 相加，整合後需以同一棵程式重新執行。

建議整合順序：保留 main 雲端骨架 → extended-view 一致性與 Worker 介面 → 寫回狀態／實值／復原 UI → timer 防重與前端期限 → 結果語意與 Worker 邊界 → 新增／合併測試及壓測 → 憲章、規格、任務與圖表同步。stash 在整合測試及審閱完成前保留。
