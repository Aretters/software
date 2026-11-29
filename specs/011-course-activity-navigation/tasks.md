# Tasks: 從我的課程加入與作答

**依據** [規格](spec.md) · [計畫](plan.md) · [資料模型](data-model.md) · [導覽契約](contracts/student-navigation.md) · [驗證指南](quickstart.md)
**狀態** 待執行，兩組共同確認與人工驗收待完成。

## Phase 1: Setup

- [X] T001 [F-02] 在 specs/011-course-activity-navigation/acceptance.md 記錄 010 現況、兩組共同確認待取得、人工待執行及隔離測試資料需求。

## Phase 2: Foundational

- [X] T002 [F-02] [F-13] 在 apps/web/src/navigation/route.test.ts 定義課程活動與獨立代碼目的地測試，涵蓋錯誤參數、歷史與投影優先。
- [X] T003 [F-02] [F-13] 在 apps/web/src/navigation/route.ts 實作定位及內部返回目標解析。導覽狀態遵守「目的地、所選課程及活動、載入／拒絕狀態、返回同課目標。切換脈絡後隔離晚到回應及草稿。」網址欄位只作定位。

## Phase 3: US1 從課程進入活動（P1，MVP）

**獨立驗收**：登入且已有組籍的學生選課、選活動，確認本組身份、活動階段及返回同課。刷新不重送進入或答案。

- [X] T004 [P] [US1] [F-02] [F-13] 在 apps/web/src/ui-course-activity-flow.test.tsx 加入課程首頁、兩步進入、本組顯示、等待／作答／結果、返回與刷新測試（延遲驗證期間私有內容不可見，驗證成功後才顯示，刷新零進入與零送答），以請求紀錄核對只有明確選活動才進入。
- [X] T005 [P] [US1] [F-02] [F-12] 在 tests/integration/course-accounts.test.ts 核對現有課程活動進入、學生會話恢復及原課程組別，驗證尚無既有組別的學生不能藉結果頁加入。
- [X] T006 [US1] [F-02] 在 apps/web/src/main.tsx 將「我的課程」設為學生預設，調整學生目錄、保留歷史與投影優先。獨立活動相容入口由 US3 接齊。
- [X] T007 [US1] [F-02] [F-13] 在 apps/web/src/courses/Courses.tsx 將學生的活動選擇接到既有進入操作，只送空物件並防重，成功後轉到選定活動並保留課程脈絡。「課程、組籍、組別識別及有效狀態。由伺服器確認。」
- [X] T008 [US1] [F-02] [F-10] [F-11] [F-12] 在 apps/web/src/student/Join.tsx、apps/web/src/student/StudentWorkspace.tsx 與 apps/web/src/main.tsx 接上課程名稱與活動名稱、返回同課及原階段畫面。「活動識別、所屬課程、顯示名稱、階段。必須與會話及所選課程一致。」刷新先顯示驗證中並清除舊內容，通過後才掛載作答。核對活動會話、可信課程詳情及現有組別，沿用草稿鍵、單一活動讀取及原防重。

## Phase 4: US2 尚未加入課程或活動不可進入（P1）

**獨立驗收**：未登入、沒有課程、沒有活動、組籍撤銷、跨課連結各有明確畫面或提示。晚回應不顯示舊私有內容。

- [X] T009 [P] [US2] [F-02] [F-13] 在 apps/web/src/ui-course-activity-guards.test.tsx 覆蓋未登入、空狀態、錯配活動、撤權（Google 仍登入）、組別或活動會話不符、快速返回與延遲回應；確認返回和切換零送答。
- [X] T010 [P] [US2] [F-13] 在 tests/integration/course-activity-access.test.ts 驗證無組籍、退組後活動會話失效、跨課取得資料被拒；區分同時屬於兩課時合法各課存取與前端課程／活動錯配。
- [X] T011 [US2] [F-02] [F-13] 在 apps/web/src/courses/Courses.tsx 和 apps/web/src/student/Join.tsx 補齊錯誤提示、登入、加入或建立小組、空活動及返回入口。401／403／404 或會話與課程錯配時清除舊私有內容；晚到結果不切頁或自動重試寫入。

## Phase 5: US3 使用獨立活動代碼（P2）

**獨立驗收**：從我的課程的次要入口用原代碼加入獨立活動。課程活動代碼提示回到課程，舊連結及既有歷史／投影維持可用。

- [X] T012 [US3] [F-02] [F-13] 在 apps/web/src/ui-standalone-activity-navigation.test.tsx 驗證獨立代碼、錯誤或課程代碼、導覽契約 U2 分流表每列（含投影與歷史優先、失效會話與可信恢復）。
- [X] T013 [US3] [F-02] [F-13] 在 apps/web/src/main.tsx、apps/web/src/courses/Courses.tsx 和 apps/web/src/student/Join.tsx 提供「使用活動代碼加入」，沿用原表單與拒絕行為。「活動識別及代碼。不得作為課程組籍證明。」裸網址只在有可信脈絡時恢復活動，否則提供我的課程及獨立入口。

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T014 [F-02] [F-13] [F-15] 依 specs/011-course-activity-navigation/quickstart.md 在桌面及 360 px 驗證選課、選活動、返回、鍵盤與焦點，記錄版本及畫面至 specs/011-course-activity-navigation/acceptance.md。
- [X] T015 [F-11] [F-14] 在 apps/web/src/ui-workspace-trace.test.tsx 擴充課程與活動導航軌跡，沿用 tests/load/run.ts 驗證同版本的請求證據及 40／80 端基線，核對過載拒絕、五秒恢復及接受答案一致。
- [X] T016 [F-02] [F-12] [F-14] 跑 npm.cmd run typecheck、npm.cmd test、npm.cmd run build，將實際指令、結果及回歸範圍寫入 specs/011-course-activity-navigation/acceptance.md。
- [X] T017 [F-01] 驗證 diagrams/course-activity-components.puml、diagrams/course-activity-classes.puml、diagrams/course-activity-sequence.puml 與實作一致，核對刷新先驗後顯、獨立代碼及舊連結分流，差異同步文件再用 PlantUML 重產 PNG。
- [X] T018 [F-01] [F-13] [F-15] 依 specs/011-course-activity-navigation/quickstart.md 以兩組學生、真實手機及 Azure 驗收，於 specs/011-course-activity-navigation/acceptance.md 保留共同確認和未執行項目。

## Dependencies & Execution Order

T001 → T002 → T003 →（T004 ∥ T005）→ T006 → T007 → T008 →（T009 ∥ T010）→ T011 → T012 → T013 → T014 → T015 → T016 → T017 → T018。T014 若缺真實瀏覽器可保留待驗收並繼續自動化。T018 如缺環境或人員則保留待辦。

## Parallel Examples

US1 可分開寫前端流程與伺服器回歸。US2 可分開寫前端拒絕情境及伺服器撤權測試。US3 的入口整合與測試依序完成，因與前兩個故事共用導覽檔案。

## Implementation Strategy

US1 是本機 MVP，先驗證學生能從課程進入活動並返回。對外啟用前完成 US2 權限邊界及 US3 舊入口相容，再執行回歸及驗收。FR-001～002 由 US1 覆蓋，FR-003 由 US2 覆蓋，FR-004 由 US1 與回歸驗證，FR-005 由 US3 覆蓋。

## Phase 7: Convergence

- [X] T019 [F-02] [F-13] 在 apps/web/src/student/CourseActivity.tsx 的拒絕畫面加入「重新登入」、「加入小組」與「返回我的課程」三個可用動作，並在 apps/web/src/ui-course-activity-guards.test.tsx 驗證拒絕時私有內容已清除且動作可見，per Contract student-navigation §3 / FR-003 (partial)
