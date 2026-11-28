# Tasks: 010 介面配置與操作流程對齊 [010-UI]

**Input**: [spec.md](spec.md)、[plan.md](plan.md)、[page-differences.md](page-differences.md)、research.md、data-model.md、contracts/ui-navigation.md、quickstart.md與三張PlantUML。
**Constitution**: 2.2.0 | **Date**: 2026-11-27 | **Branch**: main
**狀態**：開始實作，完成項目見下方勾選與acceptance.md；010共同確認、真實手機／投影／Azure人工驗收未完成，009 T027及其他舊人工狀態保持。
**Tests**：使用者與FR-012要求正常、邊界、權限、相容、草稿、查詢與負載驗證。先建立對應測試，確認缺少新行為的失敗，再實作；環境錯誤或測試未找到不得視為有效結果。
**格式**：checkbox、順序ID、可選[P]、故事[USn]及路徑；[010-UI]與[F-xx]為追溯標籤。沒有實作或驗收證據不能勾選。

## Phase 1: Setup — 現況與交付基線

- [X] T001 [010-UI] [F-01] [F-13] 在 specs/010-ui-alignment/acceptance.md 建立010共同確認「待確認」、自動化及真人驗收「未執行」紀錄；沿用暫定識別與核心編號，不把009確認或單方需求當兩組同意，不修改004至009人工狀態。
- [X] T002 [010-UI] [F-01] [F-02] 在 specs/010-ui-alignment/acceptance.md 建立PageAlignmentItem清單，逐字遵守「UI-01至UI-14，恰14筆且不可重複」、「固定714d05db8469d29b3fc80a9b1e6e149190bf8f7b」、「必填，逐項引用page-differences，不把保留差異當遺漏」及「pending／aligned／preserved／out-of-scope；只有實際證據可由pending轉移」；本輪實作前全為pending。
- [X] T003 [010-UI] [F-01] [F-02] [F-14] 依 specs/010-ui-alignment/quickstart.md 記錄Node24、Git版本、既有課程／009／UID／規則測試基線至 specs/010-ui-alignment/acceptance.md，核對忽略設定；不加新套件、後端端點或migration，不讀取機敏值。

## Phase 2: Foundational — 導覽模型與共用驗證工具

**前置**：T001–T003。記錄共同確認不等於已取得確認；可在隔離環境開發，未確認不得宣稱共同啟用／交付。

- [X] T004 [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/navigation/route.test.ts 先寫舊courses／history／activity／leaderboard優先序、screen／work／source、返回前進、缺少必要courseId、未知／重複參數與外部返回網址的正常／邊界測試，無效目的地不得產生寫入。
- [X] T005 [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/navigation/route.ts 實作純解析與安全內部導航；screen白名單為「home／account／join／create-team／create-course／course／assistants／password／leaderboard／admin／new-activity」，work為「settings／questions／monitor／results／tools，僅老師活動工作區使用」；保留leaderboard→history→courses→原入口、原activity參數及OAuth returnTo限制，非法／重複值提示並replace安全預設。
- [X] T006 [010-UI] [F-02] [F-13] 在 tests/fixtures/ui-alignment.ts 建立共用角色／phase／歷史版次fixture、延遲回應、寫入計數與假計時器工具，測試NavigationContext約束：「teacher／student，由目前路徑與已驗證session決定，不由query授權」、「google／legacy-teacher／activity-session／anonymous，沿用現有可證明身分」、「只取伺服器的目前組籍，不能從URL或同名小組認領」、「只取活動回應；未知不推定第2版、不開放操作」；courseId／activityId僅目的地且需可信回應核對。

## Phase 3: US1 — 一致入口、課程與帳號 (P1)

**Goal**：UI-01至UI-05、UI-07能從固定導覽找到合法目的地。
**Independent Test**：學生、授課老師及助教各自完成課程列表→課程→返回；帳號選單開啟UID複製／登出；原非Google登入與活動代碼加入仍能用。

### Tests

- [X] T007 [P] [US1] [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/ui-navigation.test.tsx 測試角色入口、screen直接連結、原query與popstate、只有可信角色可見的導覽、無Google帳號不造UID、未登入與無權目的頁拒絕；以空帳號與失效session作邊界，不新增登入請求或scope。
- [X] T008 [P] [US1] [010-UI] [F-01] [F-02] [F-12] 在 apps/web/src/ui-course-workspace.test.tsx 測試課程卡片、授課／助教／本組標示、空課程與分開加入／建立小組、新增課程／帳號／管理目的區；包含空值、錯密碼、admin沒有teacher資格、學生教學帳號leaderboard:null及原UID複製。

### Implementation

- [X] T009 [US1] [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/navigation/WorkspaceShell.tsx 與 apps/web/src/navigation/WorkspaceNav.tsx 建立純呈現外殼與固定目錄／帳號選單；不自行fetch或登入，沿用可信props顯示入口，menuOpen／accountOpen遵守「boolean，最多一個浮層開啟；切頁後均false」，基本焦點與鍵盤入口自本步可用，完整響應於US4完成。
- [X] T010 [US1] [010-UI] [F-01] [F-02] 在 apps/web/src/courses/CourseWorkspace.tsx 將課程列表與角色快捷操作改為卡片，拆開account、join、create-team、create-course、course目的區；沿用原資料與表單回呼、驗證及UID CodeCopy，不讓呈現元件建立第二份資料來源。
- [X] T011 [US1] [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/courses/Courses.tsx 連接目的區與原home／course資料owner；course管理assistants／password／new-activity限owner，admin只放原授予教師，課程排行仍使用原course-detail並保留教學帳號限制；帳號畫面不增加輪詢，不改操作body與權限。
- [X] T012 [US1] [010-UI] [F-01] [F-02] [F-13] 在 apps/web/src/main.tsx 整合純route與WorkspaceShell，保留首頁、原教師登入、活動代碼加入、Google課程／歷史與公用投影獨立頁；集中push／replace／popstate，不讓screen覆蓋投影或歷史優先序。
- [X] T013 [US1] [010-UI] [F-02] [F-13] 在 apps/web/src/courses/Courses.tsx 納入ownerGeneration／navigationGeneration及原homeRequest／courseRequest對帳：前者只於資料歸屬或權限變更遞增、後者於同owner切目的區遞增；依contracts/request-lifecycle.md共用在途GET及原資源快取，不取消同owner資料owner，不以舊回應重開頁面；returnTarget「只允許本角色的既有內部目的地；不接受外部URL或當作登入returnTo擴權」，維持401／403／404撤銷私有顯示與錯誤重試。
- [X] T014 [US1] [010-UI] [F-01] [F-02] 執行T004、T007、T008及既有課程／UID回歸，將完整指令與實際結果寫入 specs/010-ui-alignment/acceptance.md，核對UI-01至05及07目的地；沒有真實畫面證據仍不得標14項配置全驗收通過。

## Phase 4: US2 — 老師五工作區與原合法操作 (P1)

**Goal**：UI-08至UI-11分區，原資料owner與合法操作保持。
**Independent Test**：手動／學習單來源→準備設定→題目→開始→批改→結束→結果／工具；助教走相同可用範圍，沒有owner權力。

### Tests

- [X] T015 [P] [US2] [010-UI] [F-01] [F-05] [F-06] [F-07] [F-08] 在 apps/web/src/ui-teacher-workspace.test.tsx 寫準備settings／作答monitor／結果results預設與合法work矩陣；驗證owner合法開始、開關題、批改、結束、結果及工具，助教無權動作與直接work連結被拒絕，準備期不提前開結果／回放；依contracts/tool-permissions.md逐列核對CSV／Report／Replay／Clusters／同步讀寫與批次建立者復原資格，TA對owner-only快照工具無成功資料。
- [X] T016 [P] [US2] [010-UI] [F-03] [F-04] [F-14] 在 apps/web/src/ui-workspace-lifecycle.test.tsx 寫來源切換0寫入、建立重試沿用requestId、預覽與匯入原副作用、編題／規則草稿切work保留、同revision面板初始化不重發及原useActivityView單例測試；加入dirty離開、phase改變與失效撤權邊界，以及同owner首次GET未完成往返只發1次、晚到更新原快取不導航、在途寫入切頁／換owner／unknown不盲重送。

### Implementation

- [X] T017 [US2] [010-UI] [F-05] [F-06] [F-13] 在 apps/web/src/teacher/TeacherWorkspace.tsx 建立受控五區及階段預設；activeWork／visitedPanels遵守「只能包含目前角色及階段合法項目；首次進入合法panel才初始化」，role／phase變化重驗合法性，未知rulesEdition不補新版，原viewerRole=assistant不擴權。
- [X] T018 [US2] [010-UI] [F-01] [F-03] [F-04] 在 apps/web/src/teacher/Prepare.tsx 整合manual／sheet來源偏好及下一步，保留原pending、活動建立／課程建立回呼、匯入預覽與重試requestId；選來源與已建立後下一步只導航，不複製對方預覽後才建活動的交易，不改OAuth返回限制。
- [X] T019 [US2] [010-UI] [F-03] [F-04] [F-05] 在 apps/web/src/teacher/TeacherWorkspace.tsx 將ActivityRules／TimerSetting歸settings、QuestionEditor與Google／預覽／匯入歸questions、準備monitor顯示原小組資訊；同活動合法panel首次進入後保留，以hidden及inert排除未選區，不按work換key、不新增資料hook或定時器。
- [X] T020 [US2] [010-UI] [F-07] [F-08] [F-13] 在 apps/web/src/teacher/Live.tsx 與 apps/web/src/teacher/Results.tsx 拆開純呈現區，題目導覽與原ScoringControls／ProgressFilter／GradingBatch歸monitor、正式答案與排行歸results；同一資料owner共享單例，不在隱藏結果與批改各掛一次，原ETag及版本更新維持。
- [X] T021 [US2] [010-UI] [F-08] [F-09] [F-12] 在 apps/web/src/results/ExtendedResults.tsx 與 apps/web/src/teacher/TeacherWorkspace.tsx 整理CSV、Report、Replay、Clusters及同步／查核入口到原合法results或tools，以contracts/tool-permissions.md固定最終能力：TA不可CSV／Report／Replay／Clusters，可讀display-status但不可同步管理，批次undo只限本人建立；學生保留原本組Report與合法Replay；不新增寫回者，不把後端會拒絕的舊按鈕當新權力。
- [X] T022 [US2] [010-UI] [F-01] [F-13] [F-14] 在 apps/web/src/teacher/Prepare.tsx 及 apps/web/src/teacher/TeacherWorkspace.tsx 接上dirty／pending導航守門：「有待處理寫入時禁止重複動作；離開dirty活動要提示或保留」、「原資料擁有者保存，不因切tab產生新requestId」；原編輯內容、選項ID與intents保持，失效角色立即清私有資料，不能被dirty阻擋，header導航與返回也走同邊界；原寫入在途仍屬資料owner，切頁不得取消即當回滾或重建requestId，結果不明沿原查核處理。
- [X] T023 [US2] [010-UI] [F-05] [F-07] [F-08] 執行T015–T016、原規則、建立、防重與批改回歸，逐項記錄UI-08至11、正常／拒絕與實際請求數至 specs/010-ui-alignment/acceptance.md；確認原owner仍持有live與busy，切work不重掛Prepare。

## Phase 5: US3 — 學生作答與本組成果順序 (P1)

**Goal**：UI-06、UI-12、UI-13維持原規則並易於找到操作。
**Independent Test**：同組兩端與另一組依原規則作答，重整後保持已交卷，再看本組報告及009課程分數。

### Tests

- [X] T024 [P] [US3] [010-UI] [F-10] [F-11] [F-12] [F-14] 在 apps/web/src/ui-student-workspace.test.tsx 測試活動摘要→等待／倒數→題組與單筆下注→送出／回饋→已公布成果順序，涵蓋0–3、已交卷、防重、3秒優先、截止、未公布遮蔽、學生原可用報告／回放及歷史入口。
- [X] T025 [P] [US3] [010-UI] [F-02] [F-13] [F-14] 在 apps/web/src/ui-workspace-lifecycle.test.tsx 加入學生草稿version=1、activity/group/generation/unit/definitionRevision及原requestId隔離、重連對帳與換組／登出失效測試；原loading／error遵守「沿用原操作狀態，不將失敗映射成成功或0分」，切頁不自動送答。

### Implementation

- [X] T026 [US3] [010-UI] [F-10] [F-11] [F-12] 在 apps/web/src/student/StudentWorkspace.tsx 與 apps/web/src/student/Join.tsx 整理題目及送出回饋位置，Join仍持有session與單份useActivityView；第2版保留QuestionAnswer、歷史版保留各自Answer／BatchAnswer，原key及草稿隔離不變，不增加聊天／成績輪詢或帶入音效印章。
- [X] T027 [US3] [010-UI] [F-02] [F-12] [F-13] 在 apps/web/src/courses/CourseWorkspace.tsx 保留009 mySummary與myGroup對帳、未參加／待公布／0／負分／暫定及明確更新，改為課程活動卡片與頂部本組摘要；學生結果／報告／歷史保留原資料來源與權限，無新增背景課程刷新。
- [X] T028 [US3] [010-UI] [F-10] [F-11] [F-12] 執行T024–T025、009摘要及原題組／草稿／隱私回歸，將UI-06、12、13與原始收件序／總分不變結果記入 specs/010-ui-alignment/acceptance.md；手機實際效果仍待US4及真人驗收。

## Phase 6: US4 — 手機、鍵盤與焦點 (P2)

**Goal**：UI-14及其他13項在三尺寸保持目的地與可讀性。
**Independent Test**：1280×800、390×844、360×800完成課程→活動及鍵盤導航；窄表只在區塊內捲動。

### Tests

- [X] T029 [US4] [010-UI] [F-13] [F-15] 在 apps/web/src/ui-workspace-accessibility.test.tsx 寫menu／account互斥、Escape回觸發器、導航聚焦標題、hidden／inert區不可互動及一般nav的Tab／Enter／Space測試，保留確認視窗取消優先；明列jsdom不能證明真實尺寸溢出。

### Implementation

- [X] T030 [US4] [010-UI] [F-13] [F-15] 在 apps/web/src/style.css 沿用主題變數建立>1120px頁首目錄／帳號與老師左右工作區、≤1120px收合目錄／題目上方導覽；360px主內容min-width:0、長字換行、寬表局部捲動，不新增品牌素材、音效或動畫依賴。
- [X] T031 [US4] [010-UI] [F-13] [F-15] 在 apps/web/src/navigation/WorkspaceNav.tsx 與 apps/web/src/navigation/WorkspaceShell.tsx 完成互斥選單、尺寸轉換及焦點回復；遵守「同頁焦點參照，不序列化；關閉回觸發器，完成導航聚焦目的頁標題」，使用一般nav及aria-current，不宣稱未實作的ARIA tab方向鍵模式。
- [X] T032 [US4] [010-UI] [F-13] [F-15] 在 apps/web/src/courses/CourseWorkspace.tsx、apps/web/src/teacher/TeacherWorkspace.tsx 與 apps/web/src/student/StudentWorkspace.tsx 補上各區heading、狀態／錯誤與可命名表格捲動區，按鈕有可讀名稱與焦點樣式，不用顏色作唯一提示，切頁不可把焦點留在隱藏面板。
- [ ] T033 [US4] [010-UI] [F-13] [F-15] 執行T029及真實瀏覽器三尺寸的正常／空資料／長內容檢查，結果與截圖記入 specs/010-ui-alignment/acceptance.md；記錄整頁水平溢出及表格局部捲動，沒有瀏覽器證據不勾完成，不以jsdom通過代替手機實機。

## Phase 7: Polish — 相容、請求軌跡、負載與交付證據

**前置**：自動化部分依T001–T032；T033若缺真實畫面證據可保留未完成並繼續其他自動化。正式交付仍須共同確認與必要人工驗收。

- [X] T034 [010-UI] [F-01] [F-02] [F-09] [F-13] [F-14] 在 tests/integration/ui-alignment-compatibility.test.ts 以既有fixture補齊原contracts/tool-permissions.md的完整角色／phase／工具拒絕集合（含路由允許但worker拒絕、owner與TA均只能undo本人批次、同步唯讀／寫入分開）、teacher／student課程組籍、legacy／extended／第1版／第2版不升版與不重算、正式結果／截止／寫回鎖／讀回保護回歸；核對新UI呼叫沿用原endpoint與body，無server或migration改動。
- [X] T035 [010-UI] [F-05] [F-11] [F-14] 在 apps/web/src/ui-workspace-trace.test.tsx 完成固定revision30秒比較（生命週期邊界仍在ui-workspace-lifecycle.test.tsx）：沒有切頁與每3秒切一次合法work共10次，原view實例、ETag與輪詢上限相同，已訪問panel初始化GET0、POST／PUT／DELETE0；在 tests/fixtures/ui-alignment-trace.ts 定義schemaVersion=1、feature=010、fixtureId=ui010-v1、appRevision及8固定情境的B／N計數；依contracts/load-validation.md輸出test-results/ui-alignment/trace.json，先預訪合法panel，cold GET及原revision更新另測，不含私有值、不重複累計。
- [X] T036 [010-UI] [F-05] [F-11] [F-14] 依 specs/010-ui-alignment/quickstart.md 先在 tests/load/ui-trace.ts 及 tests/load/run.ts 實作--ui-trace驗證（schema、8情境、passed、fixture與目前產品來源雜湊；缺漏／來源不符直接拒絕010模式），再依contracts/load-validation.md執行消費相同trace的兩個profile，保留seed009／100場×10單位×2子題、40端三輪及原送答外8摘要GET/秒、80端160送答/秒外16摘要GET/秒兩輪各60秒與退載5秒探測；記錄p95≤2秒、超量拒絕、無已接受答案遺失／錯排／重算至 specs/010-ui-alignment/acceptance.md，將manifest雜湊、appRevision與profile結果共同記錄；A軌跡全部情境及B兩個profile均通過才算010聯合通過，不把無--ui-trace的舊runner稱010通過或真實裝置證據。
- [X] T037 [010-UI] [F-01] [F-02] [F-14] 依 specs/010-ui-alignment/quickstart.md 執行typecheck、010全部新增測試（含route與accessibility）、既有課程／009／UID／規則與相關整合回歸及build，寫完整指令、實際測試數與失敗原因至 specs/010-ui-alignment/acceptance.md；新增測試檔須補進指南命令，未找到不得視為成功。
- [X] T038 [010-UI] [F-01] [F-13] 核對實作與 diagrams/ui-alignment-components.puml、diagrams/ui-alignment-classes.puml、diagrams/ui-alignment-sequence.puml 的資料owner、純導航與可信邊界一致；有行為變動先同步規格及圖，再用PlantUML CLI重產同目錄PNG並目視檢視，將指令與圖碼對照記入 specs/010-ui-alignment/acceptance.md。
- [ ] T039 [010-UI] [F-01] [F-02] [F-13] [F-15] 依 specs/010-ui-alignment/quickstart.md 帶使用者以老師＋兩組獨立學生、助教、管理員測14項配置，使用真實手機、投影與既有Azure環境；需要Google時只用原安全測試副本流程。記錄實際版本／尺寸／角色／操作／預期／結果／截圖於 specs/010-ui-alignment/acceptance.md，未執行保持未完成，未授權不部署或寫正式表。
- [X] T040 [010-UI] [F-01] [F-13] 在 specs/010-ui-alignment/acceptance.md 彙整17項需求、14項配置與40項任務的證據及待完成清單，同步 specs/010-ui-alignment/spec.md、plan.md、quickstart.md 的實際階段；共同確認、T033真實畫面與T039人工不足時明列未完成，不宣稱全部交付，不代勾009或其他規格。

## Dependencies & Execution Order

```text
T001 → T002 → T003 → T004 → T005 → T006
  → (T007 ∥ T008) → T009 → T010 → T011 → T012 → T013 → T014 [US1]
  → (T015 ∥ T016) → T017 → T018 → T019 → T020 → T021 → T022 → T023 [US2]
  → (T024 ∥ T025) → T026 → T027 → T028 [US3]
  → T029 → T030 → T031 → T032 → T033 [US4]
  → T034 → T035 → T036 → T037 → T038 → T039 → T040
```

採此優先順序，避免多故事同時改Courses／Prepare／共享導航。T007與T008等[P]只是同一階段不同檔案可並行，不授權跳過前置。T025與T016／T035同檔但在不同階段，必須先後執行。

T033／T039若需使用者與實機，等待時可繼續T034–T038自動化與T040部分證據整理；這不是人工已完成，兩項任務保留未勾選。若自動化失敗先修正再往後，不以順序圖當作已完成證據。

## Parallel Examples

- US1：T006完成後，T007導覽測試與T008課程目的區測試可分檔並行；T009起實作依序進行。
- US2：US1完成後，T015角色／階段矩陣與T016草稿／請求生命週期測試可並行；不與後續實作交錯改同檔。
- US3：T024學生呈現與T025學生草稿生命週期可並行；前一故事的T016必須已完成。
- US4：T029先定義驗證；T030 CSS與T031導航均須遵循同一契約，本清單採序列整合，不標假並行；三個尺寸的真人檢視可分工，但仍需各自證據。

## Implementation Strategy

先交付US1最小可驗證增量：一致入口、課程卡片與帳號／管理目的地，通過無權及009回歸後再處理老師工作區。接著完成US2與US3，再完成US4響應／鍵盤及跨故事驗收。所有階段都維持舊入口、版次、資料owner及原合法操作，不以先做外觀為由延後基本權限驗證。共同確認是共同啟用／交付門檻，記錄現況不等同取得同意。

## Coverage

| 需求 | 任務 |
|---|---|
| FR-001 | T002、T007–T033、T039 |
| FR-002 | T004–T007、T009、T012–T014 |
| FR-003 | T008、T010–T014 |
| FR-004 | T008、T013、T027–T028 |
| FR-005 | T015–T019、T022–T023 |
| FR-006 | T015、T017、T019–T023 |
| FR-007 | T020–T021、T024、T026–T028 |
| FR-008 | T024–T026、T028 |
| FR-009 | T004–T008、T013、T016、T022、T025、T035 |
| FR-010 | T009、T029–T033、T039 |
| FR-011 | T003、T005、T011、T018、T021、T026、T034–T035 |
| FR-012 | T004、T007–T008、T015–T016、T024–T025、T029、T034–T039 |
| SC-001 | T002、T014、T023、T028、T033、T039–T040 |
| SC-002 | T006–T008、T013、T015、T024–T025、T034 |
| SC-003 | T029–T033、T039 |
| SC-004 | T004、T016、T022、T025、T035 |
| SC-005 | T035–T036、T039–T040 |

| 頁面對照 | 任務 |
|---|---|
| UI-01 | T007、T009、T012、T014 |
| UI-02 | T004–T005、T007、T009、T012–T013、T031 |
| UI-03 | T007–T011、T014 |
| UI-04 | T008、T010、T014 |
| UI-05 | T008、T010–T011、T014 |
| UI-06 | T008、T013、T027–T028 |
| UI-07 | T008、T011、T014、T034 |
| UI-08 | T015–T016、T018、T023 |
| UI-09 | T015–T019、T022–T023 |
| UI-10 | T015–T017、T020、T022–T023 |
| UI-11 | T015、T017、T020–T023 |
| UI-12 | T024–T026、T028 |
| UI-13 | T024、T026–T028 |
| UI-14 | T029–T033、T039 |

## Task Counts

總計40項：Setup3、Foundational3、US1 8、US2 9、US3 5、US4 5、跨項收尾7。自動化與文件完成項目見勾選；T033／T039真人部分未完成，詳acceptance.md。

## 分析修訂追溯

U1→T015、T021、T034及contracts/tool-permissions.md；U2→T013、T016、T022、T025及contracts/request-lifecycle.md；U3→T035–T037及contracts/load-validation.md。任務仍40項；本輪38/40完成，實作與自動驗證詳acceptance.md，共同確認與T033／T039人工驗收仍未完成。

## 後續修訂（2026-11-28）

- [x] T041 [F-01] [F-02] 我的課程頁移除重複的「課程目的地」按鈕列（我的課程／我的帳號已在上方目錄與帳號選單）；新增課程、管理工具、加入小組、建立小組改列在上方目錄，只對有權限的帳號顯示，依「我的課程」已讀取的帳號資料決定，不新增導覽查詢（FR-011）。測試：apps/web/src/courses-top-menu.test.tsx、apps/web/src/ui-entry-navigation.test.tsx。
- [x] T042 [F-01] [F-02] 比照 OpenSpec 組雲端模式，課程活動統一從「我的課程」進入：上方目錄移除「活動管理」；雲端首頁「我是老師」改開「我的課程」（本機模式入口不變）；課程活動頁的返回鍵改為「返回課程」，刪除課程活動後也回到該課程；`GET /teacher/activities` 多回傳 courseId。測試：apps/web/src/prepare-course-return.test.tsx。
- [x] T043 [F-01] [F-02] 「刪除課程」從「小組管理」分頁移到課程名稱與課程代碼旁（比照 OpenSpec 組），只有開課老師看得到，各課程分頁都找得到；確認視窗不變，刪除後回到「我的課程」。測試：apps/web/src/courses-top-menu.test.tsx、apps/web/src/courses-view.test.tsx。
- [x] T044 [F-02] [F-05] 離開前提醒改為逐欄比對：記住每個欄位第一次修改前的值，離開時只有仍與該值不同的欄位才算「尚未送出」；送出成功並清空的表單、輸入後又刪回原值都不再提醒，填到一半仍會提醒並保留內容。測試：apps/web/src/leave-warning.test.tsx。
- [x] T045 [F-01] [F-02] 活動頁不再顯示「你好／登出」列（登出統一在「我的帳號 → 登出 Google」，會一併結束老師登入；只有本機模式的活動清單頁保留）。「開始活動」從「活動設定」分頁移到活動資訊區，準備中任何分頁都看得到；尚無題目時停用並提示到「題目與計分」建題；助教看不到。測試：apps/web/src/prepare-activity-header.test.tsx。
- [x] T046 [F-01] [F-02] 活動資訊區的「返回課程」「開始活動」「刪除活動」排成同一列；進入活動（整頁重新載入）後上方目錄仍保留「新增課程」「管理工具」：目錄內容依「我的課程」最近一次讀到的帳號資料，存在本分頁 sessionStorage，不新增查詢（FR-011），登出 Google 時清空。測試：apps/web/src/activity-page-menu.test.tsx。
- [x] T047 [F-01] [F-02] 作答中的「結束活動」移到活動資訊區那一列（返回課程｜結束活動｜刪除活動），確認卡片出現在該列下方；「參考答案」從「作答與批改」移到「更多工具」（助教本來就看不到）。測試：apps/web/src/prepare-activity-header.test.tsx。
