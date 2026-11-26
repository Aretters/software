# Tasks: 009 學生課程頁本組成績摘要

**Input**: spec.md、plan.md、research.md、data-model.md、contracts/http.md、quickstart.md 與三張 PlantUML 圖。
**Constitution**: 2.2.0 | **Date**: 2026-11-27 | **Branch**: main
**狀態**：功能與自動化已實作；負載已驗證，T027人工驗收與兩組共同確認未完成。僅比較表第4項，不恢復已取消的管理員專區或加入其他六項。
**Tests**：使用者明確要求正常、邊界、權限、相容性與負載測試；測試先建立，確認因缺少功能而失敗，再實作，不能把環境錯誤當作有效失敗。
**格式**：`- [ ] Txxx [P] [USn] 說明與檔案路徑`；[P] 僅代表所列同階段不同檔案可並行，仍須遵守前置依賴。

## Phase 1: Setup — 範圍與驗收基線

- [X] T001 [009-ROW4] [F-12] [F-13] 在 specs/009-student-course-summary/acceptance.md 建立驗收紀錄，分列009兩組共同確認「待確認」、自動化「未執行」、真人手機與雲端「未執行」；保留004至008原人工狀態，不把先前功能的共同確認套用009，不記錄憑證；記錄[009-ROW4]為暫定新增項，對照[F-02]／[F-12]／[F-13]既有保護，取得共同編號與確認前不得共同啟用，提交及PR沿用同一識別。
- [X] T002 [009-ROW4] [F-12] [F-13] 在 specs/009-student-course-summary/acceptance.md 記錄執行版本、Node24環境與既有測試基線，按 quickstart.md 跑既有 course-accounts／courses-view 測試並記錄實際指令與結果；不重建專案、不新增套件、migration 或登入系統。

## Phase 2: Foundational — 共用資料與測試準備

**前置**：T001–T002。記錄未確認不等於已共同確認；共同啟用／交付須待確認，隔離環境開發與自動化可繼續。

- [X] T003 [009-ROW4] [F-02] [F-13] 在 tests/integration/fixtures/student-course-summary.ts 建立隔離資料庫與可信帳號／課程／固定小組 fixture，包含兩課同名組、兩位同組學生、未參加／待公布／0／負分、多子題及已公布／未公布單位；沿用現有身分與資料庫工具，不接觸正式資料。
- [X] T004 [009-ROW4] [F-02] [F-13] 在 apps/server/src/courses/student-course-summary.ts 定義純讀摘要型別與 helper 邊界；逐字遵守 data-model.md：「與 myGroup.membershipId 相同，由可信組籍查出」、「與 myGroup.groupId 相同，僅目前有效固定小組」、「每個本課活動恰一筆，與既有 activities 同順序、同 activityId 集合」；只接收已驗證課程及組別，不建立資料表。

## Phase 3: US1 — 不進活動就看本組各場得分 (P1)

**Goal**：課程頁直接顯示參加、公布狀態及總分。
**Independent Test**：同組兩人不進活動頁即見+5、−2、0、待公布、未參加，總分3；空課程總分0。

### Tests

- [X] T005 [P] [US1] [009-ROW4] [F-12] [F-13] 在 tests/integration/student-course-summary.test.ts 加入 GET 契約與正常／邊界測試：混合案例總分3、空課程、任一組員進入即參加、只有課程組籍不算參加、參加未答在公布後為0；核對既有欄位與活動順序保持；包含本組暫定、其他組或未公布暫定不得影響本組，以及課程暫定為已公布條目OR。
- [X] T006 [P] [US1] [009-ROW4] [F-12] [F-13] 在 apps/web/src/student-course-summary.test.tsx 加入直接呈現參與狀態、活動名稱與階段、—／待公布／0／負分、空課程及總分的測試，驗證原活動入口仍可使用且不重複列兩份活動；US1即須顯示本組／課程暫定與進行中已公布小計。

### Implementation

- [X] T007 [US1] [009-ROW4] [F-12] [F-13] 在 apps/server/src/courses/student-course-summary.ts 實作固定次數集合聚合，activity_group 判參加、published_unit_state 獨立判公布、score_component_state 經 unit_membership 僅加總本組已公布部分；避免一對多 join 乘積、N+1與重新計分，題組分數只計一次。
- [X] T008 [US1] [009-ROW4] [F-12] [F-13] 在 apps/server/src/courses/student-course-summary.ts 實作 DTO 值約束：「三態互斥」not-participated／unpublished／published；分數「published 時均為整數，totalScore=wagerScore+speedScore；其他狀態全部 null」；總分「activities 中 published 項目的 totalScore 加總，可負數，空課程為0」；參加為「本組 activity_group 紀錄存在」，activityId「對應原活動清單的名稱與階段」；同時實作「僅本組已公布分數有 provisional_reason 才 true；其他狀態 false」及「任一 published 項目 provisional 為 true 即 true」。
- [X] T009 [US1] [009-ROW4] [F-12] [F-13] 在 apps/server/src/courses/courses.ts 的 course-detail 學生分支整合同一交易的組籍、活動與 mySummary，沿用可信 myGroup、private/no-store 與原錯誤語意；教師／助教回應不加入此欄位，不改既有排行榜與計分來源。
- [X] T010 [US1] [009-ROW4] [F-12] [F-13] 在 apps/web/src/courses/StudentCourseSummary.tsx 實作型別化摘要呈現，從原 activities 取名稱與階段，小組卡呈現課程已公布總分，未參加／待公布不可以0替代；進行中標示已公布得分；同時呈現本組及課程暫定提示，不延至US3。
- [X] T011 [US1] [009-ROW4] [F-12] [F-13] 在 apps/web/src/courses/Courses.tsx 整合 mySummary 與既有活動列表／小組卡，進頁取得同一包 course-detail，保留進入活動及老師／助教頁面；執行T005–T006測試並將實際結果記入 specs/009-student-course-summary/acceptance.md。

**Checkpoint**：US1 可獨立驗證；不得在未驗證US2權限前對外共同交付。

## Phase 4: US2 — 僅目前本組與已公布資料 (P1)

**Goal**：擴充摘要不擴權，不洩漏他組或未公布內容。
**Independent Test**：兩課同名組、退組／換組與偽造組別要求均只讀現行授權資料；匿名401、無權404。

### Tests

- [X] T012 [P] [US2] [009-ROW4] [F-02] [F-13] 在 tests/integration/student-course-summary-privacy.test.ts 使用T003 fixture測試匿名／過期401，未知／刪除／無組籍／非法課程404，偽造 groupId／membershipId／role query不得改歸屬；同名跨課、退組／換組、新加入同組看原組歷史及不移轉原組分數。
- [X] T013 [P] [US2] [009-ROW4] [F-02] [F-13] 在 tests/integration/student-course-summary-publication.test.ts 測試未公布判定、分數與 provisional_reason 不進摘要，未公布改判不改已公布總分；教師／管理員／助教的 leaderboard:null 保留，本課 owner／TA 學生路徑404，他課有效學生組籍可查自己摘要但不解鎖榜單。

### Implementation

- [X] T014 [US2] [009-ROW4] [F-02] [F-13] 在 apps/server/src/courses/courses.ts 核對並補齊每次讀取的登入、角色與現行 course_membership 驗證及同課 groupId 綁定；不得依組名、個人提交或用戶端參數授權，不放寬 courseRole 先判 owner／TA 的規則，錯誤不含私有資料。
- [X] T015 [US2] [009-ROW4] [F-02] [F-13] 在 apps/server/src/courses/student-course-summary.ts 限制所有分數與參加來源為可信課程及本組，排除未公布欄位且不輸出答案、判定、下注或完成進度；執行T012–T013並把實際結果記入 specs/009-student-course-summary/acceptance.md。

## Phase 5: US3 — 可更新與核對分數 (P2)

**Goal**：改判／復原／刪除後更新一致，錯誤及過期回應不偽造分數。
**Independent Test**：改判、復原、刪除後手動更新單場及總分同步；網路錯誤可重試且不顯示舊小組資料。

### Tests

- [X] T016 [P] [US3] [009-ROW4] [F-12] [F-13] 在 tests/integration/student-course-summary-refresh.test.ts 加入已公布改判／復原／刪除活動後重讀、題組不重複、整包同交易一致性與本組暫定標記測試；比對讀前後業務資料無變更、答案與分數新增0筆、外部Sheets呼叫0次。
- [X] T017 [P] [US3] [009-ROW4] [F-02] [F-13] 在 apps/web/src/student-course-summary-refresh.test.tsx 測試進頁／更新、更新中防重、載入及失敗重試、401清除帳號／摘要、404清除課程、500／網路錯誤不偽造0，以及返回／切課／切角色／登出／退組後延遲回應不可回填。

### Implementation

- [X] T018 [US3] [009-ROW4] [F-12] [F-13] 在 apps/server/src/courses/student-course-summary.ts 驗證T008已實作的暫定約束在改判／復原後同步更新：「僅本組已公布分數有 provisional_reason 才 true；其他狀態 false」及課程「任一 published 項目 provisional 為 true 即 true」；每次從既有公布狀態重讀改判／復原／刪除結果，不寫修訂或快取。
- [X] T019 [US3] [009-ROW4] [F-02] [F-13] 在 apps/web/src/courses/Courses.tsx 加入更新成績、載入／失敗／重試狀態與請求序號、role／courseId及頁面脈絡比對；切換、返回、登出、退組使舊要求失效；401／404按契約清除資料，錯誤隱藏成績而非當作0，不新增背景輪詢。
- [X] T020 [US3] [009-ROW4] [F-12] [F-13] 在 apps/web/src/courses/StudentCourseSummary.tsx 保留T010完成的暫定與進行中小計，補齊更新後的可讀文字提示，狀態使用 role=status、錯誤使用 role=alert；完成T016–T017測試並將指令及結果寫入 specs/009-student-course-summary/acceptance.md。

## Phase 6: Polish — 相容性、效能與交付證據

**前置**：T003–T020；共同交付另須T001中的009共同確認取得實際證據。

- [X] T021 [P] [009-ROW4] [F-12] [F-13] 在 tests/integration/student-course-summary-compatibility.test.ts 加入教師／助教課程管理、學生活動入口、合法排行榜、歷史legacy／extended／第1版／第2版的回歸；沿用保存來源、不升版／補造／重算或修改歷史，缺乏公布來源不得從其他帳本推算；核對只新增學生 mySummary。
- [X] T022 [P] [009-ROW4] [F-12] [F-13] 在 tests/integration/student-course-summary-query.test.ts 用多活動／多題組資料檢查 query plan 與固定查詢數，核對 activity_course、course_membership_current 及既有主鍵使用；活動增多不能逐筆追加查詢，不新增無根據產品上限或migration。
- [X] T023 [009-ROW4] [F-12] [F-13] 在 tests/load/run.ts 接入授權課程與本組摘要 GET，嚴格依 quickstart.md「可重現混合負載定義」建立固定seed=009、100場×10單位×2子題資料，正常額外8 GET/秒、過載原160次/秒外加16 GET/秒，均勻錯開且每輪檢查成功摘要內容與權限；保留既有參數，確保 quickstart.md 的指令實際涵蓋009，而非只跑舊負載就標完成。
- [X] T024 [009-ROW4] [F-12] [F-13] 執行 specs/009-student-course-summary/quickstart.md 的40端三輪與80端160次/秒兩輪各60秒指令，記錄至 specs/009-student-course-summary/acceptance.md：使用quickstart固定資料及節奏，正常每輪至少15秒、過載混合176次/秒，摘要與送答延遲分開報告；正常送答p95≤2秒、超量清楚拒絕、退載5秒內恢復、已接受答案無遺失／錯排／重算、服務不崩潰；未執行或失敗如實記錄不勾完成。
- [X] T025 [009-ROW4] [F-12] [F-13] 按 specs/009-student-course-summary/quickstart.md 執行 typecheck、009各新增測試、既有 course-accounts／courses-view 回歸及 build，將完整指令、實際通過／失敗數與原因記入 specs/009-student-course-summary/acceptance.md；新增檔案要納入命令，不以測試未找到視為成功。
- [X] T026 [009-ROW4] [F-12] [F-13] 核對最終程式與 diagrams/student-course-summary-components.puml、diagrams/student-course-summary-classes.puml、diagrams/student-course-summary-sequence.puml 一致；有變更先同步圖與設計文件，再用 PlantUML CLI 產生同目錄PNG並檢視，將圖碼對照與實際指令記入 specs/009-student-course-summary/acceptance.md。
- [ ] T027 [009-ROW4] [F-12] [F-13] 依 specs/009-student-course-summary/quickstart.md 帶使用者以兩個獨立學生帳號、老師端及實體手機驗收各場分數、參加、改判、退組與錯誤，並於既有雲端核對；結果記入 specs/009-student-course-summary/acceptance.md，無真人證據保持未完成，不以模擬代勾。
- [X] T028 [009-ROW4] [F-12] [F-13] 在 specs/009-student-course-summary/acceptance.md 彙整需求對照、實際測試、009共同確認及人工未完成清單；同步 specs/009-student-course-summary/quickstart.md 的可執行指令與規格／計畫狀態，保留其他功能未完成驗收，不宣稱未確認的共同交付。

## Dependencies & Execution Order

```text
T001 → T002 → T003 → T004
                     ↓
              T005 ∥ T006 → T007 → T008 → T009 → T010 → T011 (US1)
                     ↓
              T012 ∥ T013 → T014 → T015 (US2)
                     ↓
              T016 ∥ T017 → T018 → T019 → T020 (US3)
                     ↓
              T021 ∥ T022 → T023 → T024 → T025 → T026 → T027 → T028
```

按圖由上往下執行，US2接在US1之後，US3在兩個P1之後；避免同時修改 courses.ts 或 Courses.tsx。共用基礎完成後測試設計可先準備，但故事完成順序不變。T024須等負載接線T023；T025須包含所有新增測試。T027真人尚不可執行時，仍可在T028整理部分結果，但T027與總交付保持未完成；T001記錄任務完成不代表共同確認已取得。

## Parallel Examples

- **US1**：T005後端整合案例與T006前端呈現案例分檔，可在T004後同時撰寫；寫完確認失敗才進T007。
- **US2**：T012組籍授權與T013公布隱私分檔，可在US1完成後並行；不與T014–T015交錯修改實作。
- **US3**：T016改判重讀與T017畫面競態分檔，可在US2完成後並行。
- **跨項**：T021相容性與T022查詢效能分檔，可在三個故事完成後並行。本文件不要求啟動多代理。

## Implementation Strategy

先完成共用基礎，再完成US1最小展示（逐場摘要與總分）；正式可交付MVP還必須完成US2權限與相容驗證。之後加入US3手動更新與錯誤處理，最後跑混合負載、圖碼一致性及真人驗收。不要為加快進度移除授權測試或把共同確認改為已完成。

## Requirements Coverage

| 需求 | 任務 |
|---|---|
| FR-001 | T005–T011 |
| FR-002 | T003、T005、T012、T014 |
| FR-003 | T006、T008、T010、T018、T020 |
| FR-004 | T005、T007–T009、T016 |
| FR-005 | T012–T015、T018 |
| FR-006 | T012、T014、T017、T019 |
| FR-007 | T016–T019 |
| FR-008 | T006、T016–T020 |
| FR-009 | T009、T011、T021、T026 |
| SC-001 | T005–T008 |
| SC-002 | T012–T015、T017 |
| SC-003 | T016–T022、T025、T027 |
| SC-004 | T023–T024 |

**數量**：28項；US1 7項、US2 4項、US3 5項，共用及收尾12項。勾選僅表示有實際完成證據；人工與共同確認仍待完成。

## 範圍與共用編號（2026-11-27修訂）

使用者再次確認：只把比較圖片第4項「學生的課程頁」改為另一組的形式，逐場顯示本組是否參加、各場已公布得分與課程已公布總分。其他第1、2、3、5、6、7項均不開發；不修改原計分、活動規則或Google寫回。

本功能新增範圍識別為 **[009-ROW4]（暫定，待兩組確認共同編號）**，不得假稱既有共用E編號。保護及相容關聯沿用 **[F-02]** 組別歸屬、**[F-12]** 學生結果呈現、**[F-13]** 角色與資料隔離；這些是既有行為的保護對照，不表示核心清單已包含課程總分。所有009任務以[009-ROW4]標註，提交與PR須沿用該暫定識別及相關核心編號；取得共同編號後同步對照。共同確認狀態仍待確認，不能共同啟用或宣稱交付完成。


修訂追蹤：C1→T001及所有任務的[009-ROW4]標註；I1→T005、T006、T008、T010（US1完整暫定呈現），T018／T020僅做更新；U1→T023／T024與quickstart固定資料及混合頻率；I2→T026及同步後三圖。實作階段依 acceptance.md 的實際證據更新任務；不代勾人工驗收。
