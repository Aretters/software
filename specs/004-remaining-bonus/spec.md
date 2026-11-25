# Feature Specification — 剩餘八項加分功能

**Created** 2026-11-19
**Status** Implemented — 八項加分功能（E-01/03/05/06/07/09/10/11）已實作，自動化測試通過（tasks 55/57）；T049 實機與真實 Google 驗收、T050 最終共同交付待真人執行
**Source** [Word 對照](source-audit.md)

## Scope

新增 E-01、E-03、E-05、E-06、E-07、E-09、E-10、E-11，沿用 E-02/E-04/E-08。新建 extended 活動採本輪規則；既有 legacy/scoring-priority 活動保留原結果、提交與寫回語意。

## User Stories

### US1 結果 CSV 匯出 P1

老師於活動結束後下載題號、組別、各組答案、收件順位、判定、下注、分數及正式勝者。獨立驗收為含中文、逗號、雙引號、換行及惡意試算表公式文字的 CSV 能安全開啟，無答案仍有表頭。未結束、未登入及其他老師不能下載。

### US2 題組一次提交 P1

老師依原講義順序開放主題組，學生填完所有小題及各自下注才一起送出。驗收題組 1（1）/1（2）同交易接受或全部拒絕，同組兩端只鎖第一份；缺答、非法下注、缺/多/重複小題不保留任一順位。單題視為一個小題的作答單位。題組共用三秒資格快照與開放時段，但關題後每子題仍各算一次未搶到紀錄。

### US3 老師判錯遞補 P1

extended 活動的正式勝者為收件序中最早且已被老師判為 correct 的組。若更早的答案尚 pending，勝者為待確認，禁止將較晚組正式寫回；更早者都 incorrect 才可確定較晚 correct。全部判錯或無答對者沒有正式勝者，首次寫回不填入答案；若本系統曾寫回而該勝者現已失效，老師重新寫回時須安全還原該格至原 baseline。改判同步更新結果、報告、回放勝者標記及寫回計畫；原始 receiptSeq 及 E-02 的未搶到紀錄不追溯更改。每組原下注計分依 002，遞補不另外加分。實際 Google 寫入仍由老師按寫回按鈕觸發。

### US4 結果排行 P1

活動結束後，老師與該活動學生看到依總分降冪排列的各組榜單，負分合法，同分採競賽排名 1、1、3；同分組以名稱及 ID 穩定排列，順序不暗加分。尚有 pending 顯示「暫定排行」，改判自動更新。作答中學生仍只能取得本組資料，不可提前取得榜單。

### US5 本組學習報告 P2

結果階段學生查看/匯出本組各題答案、下注、正誤、分數、原先是否首收及最後是否勝者，以及已確認勝者的正確答案；沒有已判對答案明確顯示「尚無已確認的正確答案」，不臆測答案。老師可檢視自己活動任一組報告。學生不能指定別組，匯出不包含他組原始提交。

### US6 答案歸類 P2

老師在自己的活動依題查看完全相同與相近文字群集，原文及組別保留。使用字串比對，不呼叫 AI。預設採 NFKC、去首尾空白、連續空白合併與英文大小寫正規化；完全相同一群，相近採正規化 Levenshtein 相似度至少 0.85，只作建議，不自動判分或更改勝者。過長/大量資料達計算限制時仍顯示完整的精確群集，清楚提示相近比對未完成。

### US7 結束後回放 P2

老師及該活動學生在結果階段選題、播放/暫停/重播與切換 0.5/1/2 倍速，依原收件序顯示各組送達相對開題秒數，標示原首收組及正式勝者。回放不產生新提交或計分。缺少歷史開題時間顯示無法計算秒數，不捏造時間。活動未結束不可取得回放資料，投影不開放作答中各組進度。

### US8 整場倒數自動結束 P2

老師準備階段可選不計時，或設定整數 1–3600 秒。從按開始活動起計時，倒數不因換題、重整或重連重設。收到完整資料時刻小於截止才可能接受；恰好截止與之後拒絕。已在 FIFO 的截止前有效要求依原順序處理。時間到以同一結束交易關閉當前單題或整組、結算未搶到紀錄並進 results，手動結束與自動結束競爭也只結算一次。重啟後從持久期限恢復，到期活動在對外服務前收斂為結果。

## Functional Requirements

- FR-001 [E-01] 結束後老師可安全匯出完整 CSV；未授權與未結束拒絕。
- FR-002 [E-09] 題組以精確完整子題集合原子提交，各小題答案 1–512 字、下注明確為整數 0/1/2/3。
- FR-003 [E-09/E-02/E-04] 作答單位一次開關，資格在開放題組時消耗一次，關閉後按每子題更新連續紀錄，重送不重算。
- FR-004 [E-05] 正式勝者採上述老師判對及較早 pending 阻擋規則；保留原始收件序與 002 分數紀錄。
- FR-005 [E-05/F-09] 結果與原格寫回採相同正式勝者及結果版本；改判後重新寫回須驗證原格等於原 baseline 或本系統上次讀回確認的值，其他內容變動停止。新正式結果為 pending/none 而該格仍是本系統上次已確認的答案時，明確重新寫回須還原原 baseline（原為空白則清除單格），不得留著失效勝者答案。
- FR-006 [E-10/F-13] 排行只在結果階段對該活動參與者開放，負分、同分與 pending 皆有明確顯示。
- FR-007 [E-07] 學生報告及下載限會話本組，正確答案只引用已確認正式勝者。
- FR-008 [E-06] 老師可看精確與建議相近群集，原文保留、計算有界且不自動判分。
- FR-009 [E-03/F-13] 回放資料只在結果階段提供，動畫按保存時間與順位重播，不改資料。
- FR-010 [E-11] 整場期限持久保存、伺服器執行、截止恰好拒收、自動及手動結束冪等。
- FR-011 [E-08] 所有新畫面重整/重連恢復現有狀態與期限，不補建活動或組別。
- FR-012 所有輸入有驗證及清楚錯誤、owner/學生組別與階段檢查在伺服器；每功能至少正常與邊界測試，部署秘密僅環境提供、不進程式或日誌。
- FR-013 新規則以新活動 profile 啟用，歷史活動不補造分數、勝者或時間；實作後記錄命令、結果、未完成驗收與圖碼對照。

## Success Criteria

- SC-001 八項功能各自正常與邊界自動化案例全部通過。
- SC-002 同組題組雙端並發只接受一份完整題組；任何非法題組新增提交數為 0。
- SC-003 結果、排行、報告、回放標記及寫回計畫引用同一結果版本；改判及重播不重複結算。
- SC-004 結果前學生取得他組答案/排行/回放數量為 0；結果後報告仍無他組原始提交。
- SC-005 截止前 1 ms/恰好/後 1 ms、排隊、重啟及手動/自動競爭測試符合規則；正常環境倒數到期後 2 秒內兩端進結果。
- SC-006 舊 75 測試基線保持通過，40 端三輪 p95≤2 秒、80 端 160 次/秒兩輪各 60 秒無已接受資料遺失/錯排/重算，退載 5 秒內恢復。
- SC-007 PlantUML 三張圖與 PNG 齊全且實作後核對一致，人工 Google 寫回/還原與跨組結果明確記錄，不代勾。

## Clarifications

2026-11-19 使用者確認 E-05 結果與寫回採老師判對的遞補組；E-09 題組同送、每小題分別下注計分；E-11 整場倒數。

## Assumptions and gates

- 本輪將文件其餘八項列入規劃，不把文件空白的採用欄當成兩組同意；實作前 T001 記錄新範圍的共同確認。
- 相似度 0.85、競賽同分排名、最長 3600 秒、報告用已判對答案均為具體化預設，未冒充使用者逐項回答。
- 憲章 1.1.0 已明定 extended 活動的 E-05、可信到期與安全寫回；T003 核對 II/III/IV 與設計一致，不再次修憲。T001 新範圍共同確認仍待完成；只擴充 extended，保留原始順位。
- 每作答單位最多 20 個子題、題組要求上限 64 KiB；全表最多 500 小題，其餘一般 JSON 仍 4 KiB。超出於匯入或送出前清楚拒絕。
- 已完成的 002 T028、003 人工驗收如仍待驗收繼續保留，不由新任務代勾。

## Diagrams

[組件圖](../../diagrams/remaining-bonus-components.puml) / [PNG](../../diagrams/remaining-bonus-components.png)
[類別圖](../../diagrams/remaining-bonus-classes.puml) / [PNG](../../diagrams/remaining-bonus-classes.png)
[時序圖](../../diagrams/remaining-bonus-sequence.puml) / [PNG](../../diagrams/remaining-bonus-sequence.png)

## 2026-11-20 分析修正的規範細節

result_revision 為非負整數、初始 0；每次實際 Judgment.status 轉換（首次 pending→correct/incorrect、改回 pending、非勝者、0 分下注均包含）在同一 writer 交易加 1，一次命令最多加 1。相同狀態 no-op 與成功 requestId 重播不增加；judgment、差額 ledger、結果版本與操作 receipt 原子提交。新提交及單位開關不增加此判定版本；完整快照另帶 activityRevision 與 unitRevision，不能只用 resultRevision 驗證整個畫面。

BatchReceipt 唯一鍵為 (activity_id,group_id,request_id)，另設 UNIQUE(activity_id,group_id,unit_id) 防二次提交；requestId 是 UUID，組別取自已授權 session。SHA-256 摘要使用 UTF-8 固定鍵 JSON，鍵序為 digestVersion=1、operation=batch-submit、activityId、groupId、unitId、answers；answers 依匯入 membership ordinal 排序，每筆鍵序 questionNo、answerText、wager。answerText 使用實際儲存的 ECMAScript trim 後文字，不套 NFKC/大小寫歸類；wager 嚴格整數不轉型。排除時間/cookie/token。完成授權與結構驗證後、階段/期限/版本檢查前查成功 receipt：同鍵同摘要回原成功回應（不分配新時間/順位），同鍵不同內容或 unit 回 409 IDEMPOTENCY_CONFLICT；新鍵重交同 unit 回 409 UNIT_ALREADY_SUBMITTED。不同活動或組可用同 UUID；失敗回滾不得留下成功 receipt。

寫回 lease 由伺服器產生 operationId、單調遞增 fence、leaseExpiresAt（60 秒，每 15 秒續租）；所有續租/完成/釋放/基線更新使用 operationId+fence 比較交換。取得鎖、固定 resultRevision/targetDigest/typed baseline 與逐格操作計畫同交易；每次外部變更前持久記錄 mutationIssued，Google I/O 不持 DB 長交易。鎖期間判分與新寫回回 409 EXPORT_IN_PROGRESS；不阻擋既有成功判分 receipt 重播、讀取或活動結束。未送出變更且可證明失敗才標 failed 並釋放；可能已送出的逾時/失聯/程序重啟標 unknown，保留判分與寫回屏障，租約到期不能解鎖或重送。Google 不支援本機 fence，取消/超時不代表遠端已停止；舊回應只能追加原 attempt 稽核，不能解除後續鎖或更新已確認基線。

unknown 復原只允許 owner 明確要求只讀查核，不自動重送：必須先有可信的舊變更已終止證據（例如確定的遠端回應），再讀回全部目標格及版面。全部等於預期可確認 success；全部等於操作前值可確認 failed；混合/第三方值維持 unknown。沒有終止證據時，即使一次讀回吻合也不能解除屏障；提示停止寫回並由人工協調表格復原，保留未解決狀態，不能宣稱租約能保證恢復。所有結案仍需當前 operationId+fence CAS，過期持有者不得自行結案。

歸類正規化固定依序 NFKC → ECMAScript trim → 連續 Unicode White_Space 合為單一 ASCII 空格 → ASCII A–Z 轉小寫；長度及 Levenshtein 距離 d 都以 Unicode code points 計算。相似度為 1−d/max(lenA,lenB)，雙空為 1、單空為 0；門檻用整數 100×(maxLen−d)≥85×maxLen（含恰等於 0.85）。先完整精確分桶，再按正規文字 code-point 字典序排序，採 complete-link first-fit：候選桶與群內每桶皆達門檻才加入第一個符合的群，否則新建群；禁止傳遞連鎖合併。保留精確桶、原文與建議分開呈現，不改判分。

近似分析限該題全部提交數≤200 且每筆正規化後≤128 code points；任一超限，回全部精確桶與 approximateComplete=false、reason=too_many_answers/answer_too_long，不做抽樣或未定義分頁。全伺服器最多 1 執行+2 等待，滿載 503 ANALYSIS_BUSY 與 Retry-After: 1；等待上限 2 秒、開始執行後上限 2 秒，超時回完整精確桶及 queue_timeout/compute_timeout。計算逾時須終止並替換 Worker，不能僅 Promise.race 留背景工作。回應包含 snapshot 的 activityRevision/unitRevision/resultRevision 及 submissionRevision/currentSubmissionRevision/analysisVersion/stale、exactGroups、suggestedGroups、totalCount、approximateComplete、reason；只讀快照不混版。

### U1：答案歸類提交版本與失效規則

- 新增 QuestionSubmissionVersion，主鍵 (activity_id,question_no)，submission_revision 為持久非負整數。新匯入題目從 0 開始；004 遷移對既有題目以已保存的有效 Submission 筆數初始化，不變更答案、時間、順位、分數或舊 profile 行為。
- 每題每新增一筆有效提交，在答案與成功 receipt 的同一 writer 交易將該題 submission_revision 加 1；題組成功時每個子題各加 1。無效要求、同組雙端落敗、成功重播及回滾不增加；判分、改判、開關題亦不增加。並發新增不可遺失加一，重啟保留版本。resultRevision 仍只表達判定變更，不能當作答案集合的版本。
- 歸類在同一 SQLite 讀取交易擷取題目所有答案及 submissionRevision，之後只把這份不可變快照交給 Worker。analysisVersion 固定為 cluster-v1；分析結果識別為 (teacherId,activityId,questionNo,submissionRevision,analysisVersion,match)。既有 activityRevision/unitRevision/resultRevision 僅為背景資訊，不能取代此識別；歸類輸出不混入判定/勝者等可變結果。
- 新提交成功即使該題舊分析快取失效，不因其他題或改判使純文字歸類失效；快取只在當前版本完全相符時可重用。無論命中快取與否均重新驗 owner/phase。HTTP 歸類及狀態回應採 Cache-Control: private, no-store，不支援條件式 304；伺服器若保留計算快取，依上述完整識別管理，全伺服器最多 32 筆、TTL 60 秒、LRU 淘汰，老師登出移除其項目。
- 回應前以新的只讀查核取得 currentSubmissionRevision，回傳 submissionRevision、currentSubmissionRevision、analysisVersion、stale；兩版本不同則 stale=true，仍只回原完整快照，不混加新答案、不宣稱最新、不把舊工作登記為當前快取。回應後才到達的新答案由老師 view 後續輪詢偵測；此規則不承諾網路傳送期間無新提交。
- 老師 view 只對有權查看的題目提供 submissionRevision；學生回應/ETag 不新增全組提交版本或計數，避免洩漏他組作答進度。UI 比較目前活動、題目、match、analysisVersion、已知最新 submissionRevision 及本地 request generation；切題、登出或新請求後的舊回應不得覆蓋新畫面。stale 或輪詢發現新版時，舊群集標示「答案已更新，請重新分析」，停止把它當作最新；由老師明確重新分析，不自動重試循環或繞過有界佇列。


## 合併後相容性補充（2026-11-21）

本輪選取本機備份修正時，005 的 Azure／HTTPS 同源入口、Web OAuth 及 DB exclusive 啟動介面必須保留。新建 API 保留可選 profile，新增初始 durationSeconds 意圖防重；timer 設定以 requestId／expectedRevision 經同 FIFO 處理。老師 extended view 的判定、總分、正式結果及版本為同一讀交易；寫回不明時提供只讀查核入口並停用再寫／改判操作。學生到期後停止表單送出，但實際收件與結束以伺服器為準。這些修正不改既定計分與優先權規則。
