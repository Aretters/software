# Implementation Plan — 信心下注、優先作答與本組總分

**Branch** `master`　**Date** 2026-11-19　**Spec** [spec.md](spec.md)

## Summary

在既有課堂搶答系統加入逐題回合、0 至 3 分下注、老師正誤判定與改判、本組累計分數，以及連續三題未搶到的 3 秒優先機會。新活動採用逐題模式；歷史活動沿用原流程，由活動模式決定服務行為。

## Technical Context

- **Language/Version** — TypeScript strict、Node.js 24。保留既有直接執行 TypeScript 的命令設定。
- **Primary Dependencies** — 既有 React、Vite、Fastify、better-sqlite3、Google Sheets OAuth。此功能不增加執行套件。
- **Storage** — SQLite WAL、單一 worker、短交易。新增版本化 migration，原資料保留。
- **Testing** — Vitest 整合及畫面測試、可注入時鐘、現有 40／80 端負載驅動器、兩組與手機人工驗收。
- **Target Platform** — Windows 本機老師入口及區網手機學生入口，沿用角色選擇首頁。
- **Project Type** — 同程序雙入口網頁應用。
- **Performance Goals** — 判定後 2 秒內更新同組總分；沿用 40 端 p95 ≤2 秒、80 端退載 5 秒內恢復及超載可結束。
- **Constraints** — 下注整數 0／1／2／3，負分合法；所有組已受理答案都可判分；三秒邊界由伺服器決定。結束前學生只能看本組分數、下注與判定。
- **Scale/Scope** — E-02、E-04、本組總分、必要逐題操作；其他選做另行規格化。

## Constitution Check

| 原則 | 規劃前與設計後核對 |
| --- | --- |
| I 共用基線 | 使用者已確認數值規則。文件追溯 E-02、E-04 與受影響 F-05／F-06／F-11／F-13／F-14。核心交叉驗收與雙方選做範圍、公式及驗收條件的共同確認，均須在新增功能實作開始前完成並記錄。 |
| II 角色與階段 | 判定與開關題均驗證老師；逐題回合在作答階段內進行，結果階段仍可判分。 |
| III 收件順序 | 開題、送答、關題、判定、結束共用有界 FIFO；優先資格與收件時間在伺服器驗證。 |
| IV 學習單 | 仍依最早受理答案寫回原格，判分不改勝者與題目對應。OAuth 與外部寫入沿用原契約。 |
| V 可重現證據 | 每個故事安排正常與邊界、自動化、負載及多端驗收，見 quickstart。 |
| VI 圖表優先 | 三張圖為主要藍圖，下表對應程式責任，實作完成須記錄逐一比對。 |
| 安全與資料 | 秘密由環境供應；沿用已授權的本機 OAuth JSON。伺服器驗證所有輸入，不記錄答案、憑證或完整要求。 |

本次設計未新增憲章例外。選做共同確認與核心交叉驗收是開始實作的前置條件，不能將設計檢查視為功能測試完成。

## Project Structure

### Documentation (this feature)

- [研究與設計決策](research.md)
- [資料模型](data-model.md)
- [操作與資料契約](contracts/http.md)
- [驗收指南](quickstart.md)
- [組件圖](../../diagrams/scoring-priority-components.puml)及[PNG](../../diagrams/scoring-priority-components.png)對應 rounds、scoring、views 服務。
- [類別圖](../../diagrams/scoring-priority-classes.puml)及[PNG](../../diagrams/scoring-priority-classes.png)對應回合、下注、判定、結算及優先紀錄。
- [時序圖](../../diagrams/scoring-priority-sequence.puml)及[PNG](../../diagrams/scoring-priority-sequence.png)對應開題、優先期、收件、關題與判分。

### Source Code (repository root)

```text
apps/server/db/002-scoring-priority.sql
apps/server/src/db/worker.ts
apps/server/src/activity/rounds.ts
apps/server/src/activity/scoring.ts
apps/server/src/activity/receive.ts
apps/server/src/activity/end.ts
apps/server/src/activity/views.ts
apps/server/src/http/round-routes.ts
apps/server/src/http/scoring-routes.ts
apps/server/src/http/session-routes.ts
apps/server/src/http/live-routes.ts
apps/server/src/http/view-routes.ts
apps/web/src/student/Answer.tsx
apps/web/src/student/Join.tsx
apps/web/src/student/Results.tsx
apps/web/src/teacher/Prepare.tsx
apps/web/src/teacher/Live.tsx
apps/web/src/teacher/Results.tsx
apps/web/src/api/useActivityView.ts
tests/integration/
tests/load/
```

**Structure Decision** — 重用現有 writer、FIFO、角色會話和輪詢。優先與計分各由單一服務維護，兩者的更新在資料庫交易內完成。

## Implementation entry gate

目前核心交叉驗收與雙方選做規則的完成證據尚未齊備，實作入口為待通過。任務生成可繼續，但新增程式實作必須先記錄核心 F-01～F-15 交叉驗收，以及雙方對 E-02／E-04 的範圍、公式和驗收條件的確認。證據沿用 [核心驗收指南](../001-classroom-buzzer-flow/quickstart.md)，在本功能 [驗收指南](quickstart.md) 引用結果。缺項須保留未完成，不能放到最後才補作前置確認。

## Design and Delivery

1. 在首次執行版本 002 前完成全部 schema，包括活動模式、下注、回合、優先狀態、資格快照、判定、分數紀錄和操作回應。先測試完整升級，再標記版本 002 已完成。已執行的 migration 固定內容，後續 schema 變更使用 003 以上新版本。既有活動標為 legacy，新建活動由伺服器明確寫入 scoring-priority。舊提交下注欄為 NULL，不補造歷史分數。
2. US1 必須同時具備老師基本開題／關題按鈕及相應版本讀取，下注與判分可在此增量由網頁完成。 US1 也完成活動結束時原子關閉目前題目，確保已收答案可於結束後判分。US3 再於這筆交易接入優先紀錄結算。US3 再加入資格、倒數與提示。新模式開始活動只進入作答階段，題目尚未開放。老師按原表順序開題，關題後可開下一題，不必等待全部正誤判定。全場結束同一交易關閉當前回合、更新一次連續紀錄並停止收件，尚未開放的題保持無作答。
3. 開題交易保存每組資格快照並消耗資格，優先組連續次數歸零。無優先組時立即全班開放。開題、關題與送答由同 FIFO 串行。完整要求在入列前記錄伺服器時刻，並驗證其屬於該回合的開題時間區間；倒數僅供顯示。
4. 關題交易依本題最小 receiptSeq 決定成功組，成功組歸零，其他組加一。只有 open→closed 轉換成功才更新連續紀錄，重送關題不重算。
5. 判定採版本比對；交易中更新判定、追加分數差額紀錄並增加可見版本。相同判定是無變更重試，較舊版本意圖不同則提示重新載入。改判不追溯改變優先紀錄。
6. 啟動角色頁先從該角色的 session 恢復端點取得身分與活動，再開始輪詢。學生從會話恢復綁定活動；老師由明確的活動路徑查詢參數恢復選定活動並經伺服器驗證存在性。過期回登入／加入畫面。學生資料由伺服器先按會話過濾。本組總分由結算增量加總，無結算為 0。分數只顯示在各自畫面，全班答案結果沿用原展示流程。
7. 完成單元與整合後跑舊流程回歸、新流程正常與超載、多端與兩組交叉驗收。輸出指令、結果及圖表比對證據。

## Complexity Tracking

採用活動模式保留舊活動，是已存在全題開放資料的相容需求。版本化判定與追加差額確保並行操作及改判可重算。技術未知已於研究文件決定，無待釐清技術項目。

