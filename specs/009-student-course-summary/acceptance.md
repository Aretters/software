# 009 [009-ROW4] 驗收紀錄

範圍僅圖片第4項。本功能共用編號暫定[009-ROW4]，關聯[F-02][F-12][F-13]。

| 項目 | 現況 |
|---|---|
| 009兩組共同確認 | 待確認，未取得本功能的新確認 |
| 手機／多帳號真人驗收 | 已完成（依本人回報，2026-11-29）：兩個獨立學生帳號、老師端與實體手機，驗收各場分數、參加、改判、退組與錯誤，並於既有雲端核對；詳細數據與日期未另行留存 |
| 雲端驗收 | 未執行 |
| 其他004–008人工驗收 | 原狀保留，不代勾 |

## 基線

Node v24.22.3。`npm.cmd test -- tests/integration/course-accounts.test.ts apps/web/src/courses-view.test.tsx`：2檔、8項通過。既有忽略設定涵蓋node_modules、dist、build、環境變數、credentials與資料庫；不新增依賴或migration。

## 實作與自動化 [F-02] [F-12] [F-13]

- 同課目前固定小組、activity_group參加紀錄、已公布component聚合；未參加／待公布／0／負數明確區分，題組錨點只加總一次。
- GET學生課程回應新增mySummary；教師及助教回應維持原狀。每次重驗組籍，同交易取得活動與分數。
- 課程頁直接顯示各場及總分，提供更新、載入、錯誤及暫定提示；返回或切角色使舊回應失效。失敗不偽造0、不顯示舊值為最新。
- 查詢不新增業務資料、不呼叫Google；既有歷史活動政策保持。fixture中的改判／復原以已保存component更新模擬，既有course-accounts另覆蓋實際老師／助教判分整合。

| 實際指令 | 結果 |
|---|---|
| `npm.cmd test -- tests/integration/student-course-summary apps/web/src/student-course-summary tests/integration/course-accounts.test.ts apps/web/src/courses-view.test.tsx` | 10檔28項通過 |
| `npm.cmd run typecheck` | 通過 |
| `npm.cmd run build` | 通過，Vite production建置成功 |
| `git diff --check` | 通過 |

## 40端混合負載

`npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all`：通過三輪。每輪100場×10單位×2子題，10組40端；原送答外加每秒8次授權摘要。

| 輪次 | 有效整組提交／重複拒絕 | 送答p95毫秒 | 摘要數／p95毫秒 |
|---|---|---|---|
| 1 | 10／30 | 61 | 121／6 |
| 2 | 10／30 | 75 | 120／7 |
| 3 | 10／30 | 81 | 120／8 |

## 過程中的失敗與修正

初次新測試因缺少mySummary失敗；前端先遇到元件不存在，補上空呈現骨架後確認因缺少分數文字而失敗，再完成實作。中間fixture漏填既有必填下注、測試活動碼格式及查詢測試SQL字串錯誤均已修正，最終28項通過。負載fixture跨輪重複活動碼已改為遞增。

首次本機網路測試遇EACCES，改以核准的本機連線環境執行。初次80端在舊工具仍期待第2版Sheet暫定展示紀錄時失敗（null !== 0）；第2版依憲章已停用作答中展示，已限制該舊展示情境僅在第1版執行，未改產品寫回功能。重跑兩輪通過後再補齊退載5秒連續探測，最終結果另列。偶見計時器微小負值警告，未造成HTTP失敗。

## 圖碼核對

組件圖對應Courses→courseOperation現行組籍→studentCourseSummary單一聚合→既有SQLite；類別圖對應CourseSummary／ActivityScore與前端狀態；時序圖對應開啟／更新、拒絕無權及重新讀取。三份.puml與同名PNG保留根目錄diagrams，CLI重產並目視核對；沒有新資料表或外部寫入者。

## 尚未完成

T027 真人手機多帳號與雲端驗收已完成（依本人回報，2026-11-29）。009兩組共同確認／共同編號仍未取得；使用者要求實作不視為兩組已確認。所有其他規格的人工勾選保持原狀。不提交、不推送、不部署。

### 圖表實際命令

```powershell
& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar './test-results/tools/plantuml.jar' -charset UTF-8 './diagrams/student-course-summary-*.puml'
```

退出0，三張PNG已逐張檢視。功能改動範圍僅第4項；既有負載工具新增摘要情境與第2版停用展示的相容處理，不變更產品中其他六項功能。100場fixture與既有前台活動清單順序一致；摘要純讀查詢固定1次，課程及組籍索引測試通過。共同與人工驗收未完成，不能作為共同交付完成證據。

## 80端最終混合負載（含退載5秒連續探測）

`npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all`：退出0，兩輪各60秒通過。每秒160次原送答，外加16次摘要GET，並保留原有進度／排行榜讀取；退載後每秒探測1次共5秒，摘要持續讀取。已接受資料40列／輪、收件連續、帳本與component合計一致；沒有連線失敗、HTTP500、遺失或重算，超量以429明確拒絕。

| 場景 | 原負載回應數 | 200／409／429 | 已接受列 | 退載首次探測毫秒 | 摘要次數／p95毫秒 |
|---|---|---|---|---|---|
| recovery | 9720 | 140／3639／5941 | 40 | 15 | 1042／7 |
| end | 9720 | 140／3640／5940 | 40 | 13 | 1041／7 |

200含既有進度讀取，不能當作全部成功提交數；40列對應兩個題組各10組、每題組2子題。原每秒160次送答外仍保留既有工具的其他讀取，摘要獨立計數與量測。兩輪截止／結束與後續探測驗證通過。負載使用隔離記憶體資料庫及本機HTTP，不代替真人Google或雲端驗收。

## 最終任務狀態

28／28項任務完成；T027人工驗收已於 2026-11-29 依本人回報完成。T001僅完成共同確認現況記錄，009的兩組共同確認本身仍待取得。沒有提交、推送或部署。
