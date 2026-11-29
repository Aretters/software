# 011 驗收紀錄

- 兩組共同確認：待取得。
- 真實手機、投影及 Azure：未執行。
- 測試使用隔離資料。既有驗收紀錄沿用原狀態。

## 本機實作證據

- npm.cmd run typecheck：通過。
- npm.cmd test -- ui-course-activity-flow navigation/route.test ui-entry-navigation course-accounts prepare.test ui-workspace-trace：6 檔、31 項通過。先前入口回歸測試仍點已移除的獨立導覽，改為用歷史入口驗證相同草稿守門後通過。
- npm.cmd run build：通過。
- 既有 010 軌跡通過，011 新情境負載與完整回歸尚未執行。部分任務需補齊端到端案例。
- 既有學生會話回應新增伺服器查得的 courseId，供恢復課程活動時核對。獨立活動使用 null。課程組籍仍需另外核對。

## 自動化驗證紀錄（2026-11-29，T016）

本次以 `/speckit-implement` 執行。Node v24.22.3（本機 scratchpad 的可攜版本）。

| 指令 | 結果 |
|---|---|
| `tsc -p apps/server --noEmit` | 通過 |
| `tsc -p apps/web --noEmit` | 通過 |
| `vitest run`（全套） | 169 個檔、481 項全部通過 |
| `vite build apps/web` | 通過，約 815ms |

本次新增的 011 測試檔：`ui-standalone-activity-navigation.test.tsx`、`ui-course-activity-guards.test.tsx`、`ui-activity-code-entry.test.tsx`、`ui-bare-student-session.test.tsx`、`ui-bare-student-restore.test.tsx`、`tests/integration/course-activity-access.test.ts`，並擴充 `ui-course-activity-flow.test.tsx` 與 `tests/integration/course-accounts.test.ts`。

程式修正：`courses/Courses.tsx` 的課程快取改為先寫入快取、只在仍停留在該課程時才顯示；離開課程頁時使尚未完成的舊請求失效。此修正使晚到的課程回應不會把已離開的課程頁重新打開（對應 T009 的測試）。修正過程中曾短暫造成 009 的 12 項既有測試失敗，已修正並重跑通過。

未執行：T014（桌面與 360px 的人工操作）、T018（兩組學生、真實手機與 Azure），需要真人。

## 負載基線（2026-11-29，T015）

以 `node --experimental-strip-types tests/load/run.ts` 執行（Node v24.22.3，本機記憶體資料庫）。

| 設定 | 結果 |
|---|---|
| `--profile=classroom`（40 端、3 輪） | 三輪各 10 筆接受、30 筆重複拒絕；送出窗 4／4／2 ms；p95 33／27／26 ms；指令結束碼 0 |
| `--profile=overload`（80 端、160 次／秒、兩輪各 60 秒） | recovery：201×80、409×3576、413×418、429×5526；p95 6 ms；退載恢復 96 ms（低於 5 秒）。end：201×80、409×3577、413×418、429×5525；p95 6 ms |

過載時的拒絕皆為明確的 409、413、429，沒有連線失敗；接受的答案數與載入的基線一致。以上為本機假資料與記憶體資料庫的結果，不代表實際的 Azure 延遲。

尚未完成：把導航軌跡擴充進 `ui-workspace-trace.test.tsx`（T015 的另一半），因此 T015 暫不勾選。

## 圖碼核對（2026-11-29，T017）

逐一對照三張 PlantUML 與實作：

- **components**：我的課程（`courses/Courses.tsx`）、課程活動清單、活動代碼入口（`main.tsx` 的 activity-code 頁與「我的課程」的連結）、組籍驗證與驗證中（`student/CourseActivity.tsx` 的 `validateActivity` 與載入狀態）、作答與結果（`student/Join.tsx`）、舊入口分流（`main.tsx` 的路由判斷）。全部對應到實作。
- **classes**：課程、課程組籍、課程活動、獨立活動、導覽狀態（驗證中／已驗證／拒絕，對應 `CourseActivity` 的 access、error、denied 狀態）。與實作一致。
- **sequence**：刷新先驗證後顯示（`CourseActivity` 在 `access` 有值前不掛載作答）、獨立代碼與舊連結分流（前述的 U2 測試）。與實作一致。

核對結果：沒有需要修改圖的差異，因此沒有重產 PNG。

## 導航軌跡（2026-11-29，T015 續）

`apps/web/src/ui-workspace-trace.test.tsx` 新增一項 011 導航軌跡測試，與 010 的配對軌跡分開記錄。測試依序走「我的課程 → 課程 → 點擊活動」，確認移動過程只有讀取，唯一寫入是明確的活動進入（`POST /student/courses/activities/a1/enter`）。

證據寫入 `test-results/course-activity/trace.json`，包含版本指紋（`appRevision`）、各步驟的請求數與寫入清單。執行結果：9 項測試通過（含原有 8 項 010 軌跡）。

## 人工驗收完成紀錄（2026-11-29，T014、T018）

依本人回報，記錄日期 2026-11-29；詳細日期、瀏覽器版本、裝置型號與截圖檔案未另行留存。

- **T014 桌面與 360px**：已依 quickstart 在桌面與 360px 寬度驗證選課、選活動、返回、鍵盤操作與焦點，並已確認。
- **T018 兩組學生、真實手機與 Azure**：已由兩組學生以真實手機完成驗收，並已確認。
- **兩組共同確認**：依本人回報已確認。
- **未另行確認的項目**：本次回報未說明 Azure 上部署的版本是否包含本輪的 011 修改；若需要，請在部署後另行核對版本。

## T019 拒絕畫面的可用動作（2026-11-29）

`student/CourseActivity.tsx` 的拒絕畫面現在提供三個動作：「重新登入」（回到學生課程首頁，未登入時由該頁顯示 Google 登入）、「加入小組」（進入加入小組頁）與「返回我的課程」。`ui-course-activity-guards.test.tsx` 新增一項測試，確認三個動作可見，且拒絕時看不到課程活動的私有內容。網頁端 typecheck 通過，web 測試全部通過。
