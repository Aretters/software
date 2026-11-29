# 004 驗收與共同確認紀錄

建立日期：2026-11-20。憲章版本：1.1.0。
本文件記錄已知事實及待確認項目，不代表功能已實作或人工驗收通過。

## T001 本輪共同範圍

| 編號 | 功能 | 兩組確認 |
| --- | --- | --- |
| E-01 | 老師結果 CSV 匯出 | 已確認 |
| E-03 | 結束後搶答回放 | 已確認 |
| E-05 | 老師判錯後由最早經判對組遞補，結果及寫回一致 | 已確認 |
| E-06 | 答案字串精確／相近歸類，不接 AI | 已確認 |
| E-07 | 本組學習報告與匯出 | 已確認 |
| E-09 | 題組完整一次提交，每子題分別下注及計分 | 已確認 |
| E-10 | 結果階段各組排行 | 已確認 |
| E-11 | 整場倒數，期限到由伺服器結束 | 已確認 |

本輪使用者已確認的三項規則，來源為本對話的明確回答：
1. E-05 結果與 Google 寫回採老師判對的遞補組。
2. E-09 題組同送，各小題獨立選 0–3 分及判分。
3. E-11 採整場活動倒數，時間到自動結束。

2026-11-20 使用者於本對話明確回覆「兩組已確認上述範圍與規則」，確認問題逐列包含本輪八項與既有 004 計分、優先權及驗收規則。此回覆作 T001 新共同確認來源，不代表功能測試完成。

## 共同確認時須包含的規則

- 原始收件時間／順位不改；較早 pending 阻擋後來正式勝者；全錯／無正確答案不產生勝者。遞補不額外加分，優先資格仍依原首收計算。
- 整組原子提交；每組每單位只接受一份，各小題獨立下注 0–3、獨立判分。延續三題未搶到、下一題先答三秒。
- 排行同分採 1、1、3，負分合法；學生只有結果階段看到全組排行／回放，報告仍限本組。
- 歸類門檻 0.85，只給建議；超限或逾時明確降級。新增答案使舊分析失效，需老師重新分析。
- 整場可不計時或設 1–3600 秒；伺服器保存期限，恰好截止不收新答案，重連不延長。
- Google 只由老師明確按寫回；寫回前核對原格，未知結果不盲目重送。各自完整條件以 spec、data-model 與 HTTP 契約為準。

## 已回報的核心與既有功能證據

本對話先前使用者已回報「兩組已完成驗收並同意」002 的 0–3 下注、答對加／答錯扣、三題未搶到下題先答三秒規則。
引用此回報僅作既有核心／002 的確認來源，不新增其人工測試細節，不推定涵蓋本輪八項。
原 002 T028、003 及真實 Google／手機／投影未完成標記保持原狀。

## 本次執行紀錄

- `check-prerequisites.ps1 -Json -RequireTasks -IncludeTasks`：成功，feature 為 004-remaining-bonus。
- 無 checklists 目錄；無 before_implement／after_implement hooks 設定。
- 已核對 .gitignore 包含 node_modules、dist、build、log、.env、credentials、SQLite 與 data，未讀取憑證內容。
- T001：共同確認已回報並記錄，完成。
- 本次尚未修改功能程式、未執行功能或負載測試；原因為先完成 T001 共同確認前置。

## 實作及人工驗收結果

尚未執行。後續逐項填入程式版本、測試資料、實際指令、預期／實際及未執行原因；不得以本文件建立代替驗收。

## T003 設計一致性核對

依前一輪唯讀分析核對憲章 1.1.0 II/III/IV：伺服器期限經FIFO、首收與正式勝者分離、pending阻擋與typed baseline安全寫回，均有對應計畫/契約/三圖與任務。U1六條在四設計文件一致。T001共同確認已補齊；T003僅設計核對，不代表程式或實測完成。

## 第一批實作結果

- T002：bonus fixtures 包含既有owner/答案/ledger、單題與題組、0–3下注與非法值、CSV及期限邊界；僅合成資料。
- T004/T005：新004 migration、SQLite一致備份、保留001–003 checksum及舊owner/答案/ledger，舊單題與新題組open限制、提交版本及寫回紀錄schema。遷移測試3項通過，與既有遷移回歸合計8項通過。
- T006：共用writer一致讀取ResultsSnapshot與base結果回歸2項通過。
- T008/T009：CSV格式/公式防護7項與下載權限案例1項通過；T010下載UI5項通過，既有結果UI回歸1項通過。
- T011：登入→建立→作答→結束→CSV核對流程1項通過。
- `npm.cmd run typecheck`（本次命令PATH優先使用本機快取Node24.22.1）：通過。
- 首次系統Node22執行遭SQLite native ABI不符，改用既有Node24.22.1後解決，未重裝依賴。
- 首次完整 `npm.cmd test`：90通過／4失敗（既有OAuth本機回呼連線限制）；兩份OAuth測試允許127.0.0.1回呼後5項全部通過，沒有Google登入或遠端寫入。
- 後續題組與遞補正在整合，相關任務在完整邊界及整合核對前保留未勾選；extended尚未對新活動啟用。

## 2026-11-20 補完紀錄（SpecKit 組 server，branch `bonus-fixes`）

| 項目 | 變更 | 驗證 |
| --- | --- | --- |
| T046 extended 啟用 | 新活動預設 `bonus_profile='extended'`；`POST /teacher/activities` 可選 `profile`（base／extended），其他值 400 | `extended-default.test.ts`：未手動改資料庫即完成題組開放、整組送出、E-05 遞補（較早判錯→判對組成為勝者）與 E-10 排行（2,1 名、-2 分） |
| 002 回歸 | scoring fixture、csv-flow 明確指定 `profile:'base'`，逐題計分規則不變 | 原 5 項 002 HTTP 流程測試通過 |
| E-06 UI（T034） | `teacher/Clusters.tsx` 掛載於作答中與結果頁 | `answer-clusters-view.test.tsx` 6 項 |
| E-11（T040–T044） | 倒數設定 API、DeadlineScheduler、老師／學生倒數顯示 | `activity-deadline.test.ts` 5 項、`deadline-view.test.tsx` 11 項 |
| 清理 | 移除誤加的 `舊作業-午餐投票器/`；移除憲章開頭暫存 Sync Impact Report | — |

指令與結果（Windows、Node.js 24.22.3）：`npm run typecheck` 通過；`npm test` 57 檔 141 項全數通過；`npm run build` 通過；本機啟動 `main.ts` 確認老師／學生頁 200、未登入設定倒數回 401。

尚未完成：T043 timer 的 expectedRevision／requestId、T045 多端整合流程、T047 負載、T048 圖碼核對、T049 實機與 Google 寫回驗收、T050 彙整；以及 T007～T033 中已有程式但尚未逐項核對勾選的任務。
# 2026-11-21 合併後本機整合驗收

基準 main `b09aa95`；選取 `backup-before-main-update` 備份的後續修正，沒有整份套用。下列紀錄為本輪實測，後面的 2026-11-20 內容仍為歷史紀錄，不能用其未完成敘述覆蓋本輪結果。尚未提交／推送或更新 Azure。

## 範圍與保留功能

- 保留 005 的 CloudEntry、Web OAuth／authorizeGoogle、Secure cookie 與 DB Worker `{path,exclusive}`；main.ts 只調整 timer route 取得共用 queue。
- 單交易 extended-view、老師查核寫回 UI、寫回前實際值保存與租約到期狀態、timer 設定版本／UUID 防重、新活動初始意圖、正式結果及過期表單、歸類 Worker exit 與 unitRevision。
- profile 可選 base／extended 與既有回應保持相容；沒有更改既定逐小題下注、判對遞補、原始順位、公平次數及整場期限規則。
- stash 原備份仍在；本次開發可依使用者新授權寫入既有 `sesson.log`，不重放先前要求排除的對話。

## 實際命令與結果

測試使用 Node `v24.22.1`，以既有 runtime 的 node.exe 執行既有 node_modules 工具；沒有 npm ci／改 lockfile，也沒有讀取正式憑證或資料庫。以下 `$node24` 為 `C:/Users/04170/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe`。

| 實際命令 | 本輪結果 |
|---|---|
| `$node24 node_modules/vitest/vitest.mjs run` | 70 個檔、174 項通過，7.67 秒 |
| `$node24 node_modules/vitest/vitest.mjs run tests/integration` | 54 個檔、130 項通過，5.16 秒 |
| `$node24 node_modules/typescript/bin/tsc -p apps/server/tsconfig.json` | 通過 |
| `$node24 node_modules/typescript/bin/tsc -p apps/web/tsconfig.json` | 通過 |
| `$node24 node_modules/vite/bin/vite.js build apps/web --config apps/web/vite.config.ts` | 通過，50 modules，約 715ms |
| `java.exe "-Djava.awt.headless=true" -jar test-results/tools/plantuml.jar -charset UTF-8 "diagrams/remaining-bonus-*.puml"` | JDK 23、官方 PlantUML 1.2026.10，exit 0；三張 PNG 重產並視覺檢查 |
| 本地 subprocess 啟動實際 main.ts，PUBLIC_ORIGIN 使用合成 HTTPS host，隔離 SQLite | /healthz、/teacher、/student 各 200；未登入 PUT timer 401；完成後停止測試程序 |

一般 Node 24 環境的等效專案命令是 `npm.cmd test`、`npm.cmd run test:integration`、`npm.cmd run typecheck`、`npm.cmd run build`。本輪測試完整保留 main 的雲端部署測試；另新增 merged-cloud-bonus 正常設定、同意圖重試、舊版本、異意圖、其他老師、建立時限及 base profile 案例。

測試前先加入備份案例以捕捉差距；整合中出現 legacy timer 錯誤碼、排程測試等待次序與歸類 mock 缺降級 reason 三項失敗。修正後 173 通過，再加入雲端聯合案例後最終 174 全通過。首次 PlantUML 因 PowerShell 將未引用的 `-Djava.awt.headless=true` 拆解而失敗，加引號後 exit 0；沒有以失敗輸出冒充 PNG 生成成功。

## 圖碼對照

| 圖 | 對應程式與本輪核對 |
|---|---|
| remaining-bonus-components | 權限、FIFO、writer／resolver、歸類快照與純計算 Worker、版本化寫回；註記保留 005 雲端入口及 DB Worker 介面 |
| remaining-bonus-classes | 題組／答案／判定、持久提交版本、原首收與正式結果、fence／lease／unknown；未更動既有 migration checksum |
| remaining-bonus-sequence | 全組原子提交、逐小題計分、重試不重新收件、同 FIFO 到期、判分結果版本、原格讀回與 unknown 屏障、歸類 stale |

檢查三張 PNG 無錯誤頁、中文標籤可讀。005 原有部署三圖保留；本輪沒有改其架構。

## 人工與未完成狀態

T049 已由本人完成：兩組、兩支手機、投影演練，以及本人 Google 授權下的真實表寫回、讀回與還原（記錄日期 2026-11-29，依本人回報；詳細操作數據與日期未另行留存）。T050 最終共同交付；005 T014 雲端 1 老師＋2 組不同裝置與網站重啟資料保留，仍保持未驗收。原 T007–T039 的逐條歷史任務勾選未整份套用備份，須按各子條件核對後更新；本輪新增 T051–T057 清楚追蹤選取整合。舊 002／003 人工狀態不變。

本地煙霧測試不代表 Azure 網站已部署新版；假 Google 讀回／清除成功也不代表真實 Google 人工驗收完成。



## 2026-11-21 最終負載結果（本輪實測）

每種模式實際執行 `$node24 --experimental-strip-types tests/load/run.ts --profile=classroom --mode=<模式>` 與 `--profile=overload --mode=<模式>`。classroom 為 40 端、10 組、3 輪；overload 為 80 端、160 次／秒、recovery／end 兩輪各 60 秒。三種模式依序執行，使用隔離 DB／本機連線。

| 模式 | 40端三輪 p95 ms | 過載兩輪 p95 ms | 退載恢復 ms |
|---|---|---|---|
| legacy | 46/38/30 | 91/8 | 570 |
| scoring-priority | 112/68/57 | 49/12 | 3601 |
| extended | 39/50/31 | 10/11 | 71 |

六個命令皆 exit 0，接受筆數與實際儲存相符、順位連續、無 status 0 連線錯誤；429／503 為有界拒絕，並核對非法輸入、重送、關題／結束拒收。extended 含兩小題／逐小題下注、優先時段、判分、CSV／歸類混合及固定期限自動結束，結束後不再收件。scoring-priority 恢復 3601ms，仍低於既定 5000ms；不得把 p95 當作所有要求的最差延遲。

輸出：`test-results/merged-classroom-*.json`、`merged-overload-*.json`；全套／整合輸出為 `final-tests.txt`、`final-integration.txt`；實際 main 雲端模式本機冒煙輸出為 `merged-main-smoke/report.json`。這不是 Azure 配額、外網延遲或實體手機壓測證據。

最終 `git diff --check` 通過；T051–T057 的本輪選取整合完成，T047 負載與 T048 圖碼文件同步更新。T049／T050、005 T014 以及其他尚未逐條驗收的原任務仍保留未勾選，沒有自動提交、推送或部署。before_implement／after_implement 均無 extensions.yml，沒有 hooks 可執行；004／005 無 checklists 目錄，無未勾品質清單 gate。


# 2026-11-25 文件一致性核對（branch `docs-consistency`）

2026-11-21 紀錄寫明「原 T007–T039 的逐條歷史任務勾選未整份套用備份，須按各子條件核對後更新」。本輪依 main `1d8ca7e`（含 PR #3、#4）逐條核對任務所列的實作檔與測試檔，並實際執行測試，將已有程式與測試證據的任務改為完成。只更新文件，沒有修改程式。

| 任務 | 實作檔 | 測試證據（本輪實跑） |
|---|---|---|
| T007 | `http/bonus-routes.ts`、`auth/validation.ts` | `tests/integration/bonus-access.test.ts` |
| T012–T017（E-09 題組） | `activity/units.ts`、`activity/engine.ts`、`http/unit-routes.ts`、`student/Answer.tsx` 等 | `batch-submission.test.ts`、`batch-answer.test.tsx`、`batch-flow.test.ts` |
| T018–T023（E-05 判錯遞補） | `activity/results-resolver.ts`、`activity/views.ts`、`sheets/export.ts`、`teacher/ScoringControls.tsx` 等 | `fallback-results.test.ts`、`fallback-writeback.test.ts`、`fallback-view.test.tsx`、`fallback-flow.test.ts` |
| T024–T027（E-10 排行） | `activity/results-resolver.ts`、`results/Ranking.tsx` | `ranking.test.ts`；畫面與流程合併於 `bonus-results-view.test.tsx`、`bonus-read-flow.test.ts` |
| T028–T031（E-07 小組報告） | `exports/report.ts`、`student/Report.tsx` | `group-report.test.ts`；畫面與流程合併於 `bonus-results-view.test.tsx`、`bonus-read-flow.test.ts` |
| T032–T035（E-06 答案歸類） | `analysis/clusters.ts`、`analysis/cluster-worker.ts`、`teacher/Clusters.tsx` | `answer-clusters.test.ts`、`answer-clusters-view.test.tsx`、`cluster-flow.test.ts` |
| T036–T039（E-03 回放） | `activity/results-resolver.ts`、`results/Replay.tsx` | `replay.test.ts`；畫面與流程合併於 `bonus-results-view.test.tsx`、`bonus-read-flow.test.ts` |
| T043、T045（E-11 整場倒數） | `http/deadline-routes.ts`、`http/prepare-routes.ts`、`activity/views.ts` | `timer-idempotency.test.ts`、`merged-cloud-bonus.test.ts`、`activity-deadline.test.ts`、`deadline-flow.test.ts` |

實際命令（Node v24.22.3）：

| 命令 | 結果 |
|---|---|
| `node node_modules/vitest/vitest.mjs run`（上列 17 個 004 測試檔） | 17 個檔、41 項通過 |
| `node node_modules/vitest/vitest.mjs run tests/integration/timer-idempotency.test.ts tests/integration/merged-cloud-bonus.test.ts tests/integration/activity-deadline.test.ts` | 3 個檔、13 項通過 |
| 全套 `node node_modules/vitest/vitest.mjs run`（main `1d8ca7e`） | 125 個檔、325 項通過 |

`tasks.md` 原本指定的 `ranking-view.test.tsx`、`ranking-flow.test.ts`、`group-report-view.test.tsx`、`report-flow.test.ts`、`replay-view.test.tsx`、`replay-flow.test.ts` 六個檔名沒有另外建立；對應案例已合併在上表的測試檔，並在各任務後註明。

**T049 已完成**：兩組、兩支手機、投影及本人 Google 授權下的真實表寫回、讀回與還原，已由本人完成（依本人回報，記錄日期 2026-11-29）。002／003 原人工驗收狀態不變。

## T050 最終共同交付彙整（2026-11-29）

**共同確認**：T001 記錄 2026-11-20 使用者回覆「兩組已確認上述範圍與規則」，八項 E 編號皆已確認，因此可標完整交付。

### 八項 E 編號

| E | 功能 | 對應 FR／SC | 任務 | 證據 |
|---|------|------------|------|------|
| E-01 | 老師結果 CSV | FR-001、SC-001 | T008–T011 | 2026-11-20 CSV 與格式防護測試；T011 登入→建立→作答→結束→CSV 流程 |
| E-03 | 結束後回放 | FR-009 | T036–T039 | 2026-11-25 `replay.test.ts`、`bonus-read-flow.test.ts` |
| E-05 | 判錯後遞補與寫回 | FR-004、FR-005 | T018–T023 | 2026-11-20 `extended-default.test.ts`；2026-11-25 `fallback-*` 系列；T049 真實表寫回與還原 |
| E-06 | 答案歸類（精確／相近） | FR-008 | T032–T035 | 2026-11-25 `answer-clusters*.test.ts`；2026-11-21 歸類負載混合 |
| E-07 | 本組報告與匯出 | FR-007 | T028–T031 | 2026-11-25 `group-report.test.ts` |
| E-09 | 題組同送、逐小題下注與計分 | FR-002、FR-003 | T012–T017 | 2026-11-25 `batch-*.test.ts` |
| E-10 | 結果階段排行 | FR-006 | T024–T027 | 2026-11-25 `ranking.test.ts`；2026-11-20 排行 2,1 名、-2 分 |
| E-11 | 整場倒數 | FR-010、SC-005 | T040–T045 | 2026-11-25 `timer-idempotency.test.ts`、`activity-deadline.test.ts`、`merged-cloud-bonus.test.ts` |

E-02、E-04 為 002 既有規則，依 2026-11-19 核心驗收，不在本輪新增範圍。FR-011（E-08 草稿與重連）由 T010、T015、T016、T022、T030、T038、T042、T044、T052、T054、T055 涵蓋。

### FR 與 SC 對照

- FR-001 至 FR-013：依 tasks.md 的 FR 標籤，每項皆有至少一個已勾任務。FR-012、FR-013 分別由 T001–T007、T046、T051、T057 等涵蓋。
- SC-001（T011、T035、T056）、SC-002（T017）、SC-003（T023、T027、T031、T039）、SC-004（T027、T031、T039）、SC-005（T045）、SC-006（T035、T047、T056）、SC-007（T048、T057 與 T049 人工驗收）。

### 實際命令與結果（沿用既有紀錄）

- 2026-11-21 合併後（Node v24.22.1，基準 main `b09aa95`）：`vitest run` 70 檔 174 項通過；`vitest run tests/integration` 54 檔 130 項通過；server 與 web typecheck 通過；web build 通過；PlantUML 1.2026.10 exit 0。
- 2026-11-25 文件一致性核對（Node v24.22.3，main `1d8ca7e`）：`vitest run` 125 檔 325 項通過；004 相關 17 檔 41 項通過。
- 負載（2026-11-21，40 端三輪 p95 ms ／ 80 端過載兩輪 p95 ms ／ 退載恢復 ms）：legacy 46/38/30 ／ 91/8 ／ 570；scoring-priority 112/68/57 ／ 49/12 ／ 3601；extended 39/50/31 ／ 10/11 ／ 71。六個命令 exit 0，接受筆數與儲存相符。scoring-priority 恢復 3601 ms，低於 5000 ms 門檻。

### 未完成與界線

- 本文件彙整的是本機紀錄。**未確認 Azure 網站已部署含本輪功能的新版**；本機煙霧測試不代表 Azure 已更新。
- 2026-11-21 紀錄寫明尚未提交、推送或更新 Azure。本次 T050 只更新文件，沒有 commit、push 或部署。
- 負載數字是本機測試，不代表 Azure 配額、外網延遲或實體手機壓測。
- 005 T014 已於 2026-11-29 由本人驗收完成（見 005 紀錄），與本輪功能無直接依賴。
- 002 T028、003 T027 的人工驗收狀態維持原樣，本次未改動其判定。
