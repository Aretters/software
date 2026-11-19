# 002 加分功能驗收紀錄

日期 2026-11-19。Windows，Node.js v24.22.1，Vitest 5.1.0。使用隔離暫存 SQLite、合成資料、假 Google client；未修改正式課堂資料庫或真實試算表。程式碼未自動提交或推送 GitHub。

## T001 核心與共同規則確認

使用者本輪明確回報「兩組已完成驗收並同意上述規則」。據此記錄核心交叉驗收及共同 E-02/E-04 規則已由使用者回報完成，通過實作入口。這是使用者回報，並非代理親自見證的手機或投影結果。

共同規則為下注 0/1/2/3、所有組已收答案均判分、答對加下注/答錯扣下注/未判定 0、負分合法、關題後可判與改判、改判按差額；每子題計未搶到次數，連續三題後下一題優先三秒，多組共用，開題消耗，正誤不改優先紀錄。既有核心歷史證據見 ../001-classroom-buzzer-flow/quickstart.md，003 的登入、owner 及 OAuth 隔離基線見 ../003-teacher-onboarding/acceptance.md。

## 自動化指令

| 指令 | 實際結果 |
| --- | --- |
| npm.cmd run typecheck | server/web 通過 |
| npm.cmd run build | 通過，39 模組，正式網頁產生成功 |
| npm.cmd test | 37 檔案、75 案例通過，0 失敗 |
| npm.cmd run test:integration | 29 檔案、62 案例通過；已包含於完整測試數，不相加 |
| npm.cmd run test:load -- --profile=classroom | legacy 三輪，每輪 40 端、10 接受/30 重複，p95 35/23/19 ms |
| npm.cmd run test:load -- --profile=classroom --mode=scoring-priority | 新模式三輪，每輪 40 端、10 接受/30 重複，p95 29/22/21 ms；判分重播後 ledger 與總分一致 |
| npm.cmd run test:load -- --profile=overload | legacy 80 端、160 次/秒、兩輪各 60 秒，p95 8/8 ms；恢復 582 ms |
| npm.cmd run test:load -- --profile=overload --mode=scoring-priority | 新模式 80 端、160 次/秒、兩輪各 60 秒，p95 16/7 ms；恢復 3580 ms，含優先期合法等待，符合 5 秒門檻 |

新模式恢復輪 9600 次回應為 201=20、400=193、409=3444、413=418、429=5525；結束輪為 201=20、400=180、409=3457、413=418、429=5525。legacy 每輪為 201=80、409=3577、413=418、429=5525。沒有請求連線失敗，已接受數與資料庫提交數一致，receipt_seq 連續；老師可關題、判分與結束，判定重播不重算，結束後受理數不增加。

首次新模式過載腳本將恢復時仍存在的優先期 409 誤判為失敗。腳本改為在五秒門檻內等優先期屆滿再重試，重跑兩輪通過，未放寬伺服器資格驗證或五秒門檻。

## 需求追溯與獨立證據

| 需求/成功條件 | 測試與結果 |
| --- | --- |
| FR-001、SC-001 下注鎖定 | wager-judgment、wager-flow、wager-judgment.test.tsx 通過；合法 0/1/2/3、非法缺漏/null/字串/小數/-1/4、同組首筆與畫面明確選擇 |
| FR-002/003、SC-001 判分與防重 | round-lifecycle、operation-replay、wager-judgment 通過；關題前拒絕、所有組可判、±6 改判、負分、0 分版本、相反並發衝突、相同操作十次重播、舊回應不逆轉新狀態；ledger 插入失敗後整筆回滾可重試 |
| FR-004/005、SC-002/004 本組分數 | score-privacy、score-sync、score-view.test.tsx 通過；初始零、負分、ledger 重算、同組雙端與老師三次判定均兩秒內一致；他組分數更新不改本組快照/ETag，304 仍帶伺服器時間 |
| FR-006/007/008、SC-003 優先權 | priority-round、priority-flow 通過；連續二/三題邊界、多組共享、截止前一毫秒/恰好/後一毫秒、未使用仍消耗、空題全組累計、重送不重算、結束同交易關題 |
| FR-009 重整與重連 | session-recovery、priority-round、priority-flow、score-view 與 wager-judgment 畫面測試通過；學生綁定組別不能由 query 改、老師 URL 存在性與 owner、整頁恢復、網路退避恢復、重啟不重開期限、FIFO 等待不改完整資料到達時刻 |
| FR-010、SC-005/006 驗證及圖表 | 自動化、正常/過載與圖碼對照完成；新增功能實機與真實 Sheets 另列 T028，未冒充完成 |

所有測試路徑位於 tests/integration/ 與 apps/web/src/。本組同步測試為本機 HTTP/React DOM 證據，不代表真實手機網路與畫面量測。

## 升級、相容與安全

- 原 001 歷史庫與已套 003、已有老師 owner 的資料庫都可升級；兩次重啟不重套、checksum 不符停止、失敗回滾測試通過。
- 002 保留原有答案/格位/owner，舊提交 wager=NULL，沒有補造 judgment 或 score_entry。新活動才採 scoring-priority。
- 002 及 003 各自沿用逐檔 registry，首次套用前由 SQLite 建立一致備份；不修改既有 001/003 SQL。
- teacherId/owner 在 HTTP 及 writer 交易中驗證，學生資料在單一讀取交易按會話組別過濾。沿用機敏資料與 OAuth 隔離回歸測試通過，不記錄答案、密碼或權杖。
- 新增操作使用同一有界 FIFO 與老師保留槽，收到完整要求後、等待前即保存時刻。執行中使用單調校時，重啟使用持久 epoch deadline，主機時鐘仍應保持正常同步。

## 圖碼核對

PlantUML 1.2026.10 + Adoptium Java 21 CLI 重新產生 scoring-priority 三張 PNG，結束碼 0。組件、類別與時序圖均已視覺檢查。時序圖已明確分開「關題結算未搶到紀錄」與「判分及改判」，ledger 與防重回應先保存才回覆。

| 圖表責任 | 程式與證據 |
| --- | --- |
| 回合、資格、收件 | activity/engine.ts、rounds.ts、receive.ts、clock.ts；priority-round/flow |
| 判定、ledger、防重 | activity/scoring.ts、operations.ts、engine.ts；operation-replay、wager-judgment |
| 角色快照與分數 | activity/views.ts、http/view-routes.ts；score-privacy、score-sync |
| 老師及學生介面 | teacher/ScoringControls.tsx、Prepare.tsx、Results.tsx；student/Answer.tsx、ScorePanel.tsx、Join.tsx；三組新增 DOM 測試 |

CLI 參數為 `-Djava.awt.headless=true -jar <暫存工具>/plantuml-current.jar -charset UTF-8 "<專案>/diagrams/scoring-priority-*.puml"`，PNG 與 puml 同目錄。

## 尚未完成的 T028

新增功能的兩支實體手機、投影演練、真實 Google 帳號網頁授權與指定測試表的原格寫回/讀回/還原，本輪未執行。需要本人操作裝置及 Google 授權；本次只以假 client 做外部整合回歸，不把原核心寫回紀錄當成本功能的新實測。

可按 quickstart.md 在本機建立新活動試用。原活動維持 legacy，需要新建活動才能看到下注、逐題開關與優先權。

完成狀態為 28/29 任務，程式、自動化及負載完成，T028 人工驗收保留未完成。
