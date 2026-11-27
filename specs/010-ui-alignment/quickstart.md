# 010 驗證與驗收指南 [010-UI]

**狀態**：實作及自動化已執行，結果見acceptance.md；真人驗收未完成。010共同確認待取得；004至009原人工驗收保持。

## 準備

Node24.x，於專案根目錄使用npm.cmd ci。沿用原環境變數及Google設定，不新增權限，不將secret／token／密碼貼進紀錄。自動化用隔離資料與現有fixture，不能改正式課程。

## 實作後執行

```powershell
npm.cmd run typecheck
npm.cmd test -- apps/web/src/navigation/route.test.ts apps/web/src/ui-workspace-accessibility.test.tsx apps/web/src/ui-navigation.test.tsx apps/web/src/ui-course-workspace.test.tsx apps/web/src/ui-teacher-workspace.test.tsx apps/web/src/ui-student-workspace.test.tsx apps/web/src/ui-workspace-lifecycle.test.tsx apps/web/src/ui-workspace-trace.test.tsx apps/web/src/ui-entry-navigation.test.tsx
npm.cmd test -- apps/web/src/courses-view.test.tsx apps/web/src/student-course-summary apps/web/src/enhancements-code-copy.test.tsx apps/web/src/enhancements-rules-view.test.tsx
npm.cmd test -- tests/integration/course-accounts.test.ts tests/integration/student-course-summary tests/integration/parity-unit-scoring.test.ts tests/integration/score-privacy.test.ts tests/integration/fallback-writeback.test.ts
npm.cmd run build
```

ui-*已新增；未找到測試不得視為成功。每個US至少一個正常及邊界案例；必測舊query與返回／前進、直接無權目的地、匿名／失效、同名跨課、UI層不擴助教權力、既有UID複製、009分數狀態、題組單下注與防重、未公布隱私、dirty切頁與phase凍結。

## 請求及草稿驗證

固定activity revision，以假計時器比較沒有切頁與連切10次合法work的30秒軌跡：相同useActivityView實例數與view輪詢上限、同ETag；已訪問panel首次GET不重發；POST／PUT／DELETE0。第一次進功能的既有GET與合法revision更新另列，不誤算輪詢。相同驗證包含Courses account／course／leaderboard目的區，009更新仍僅使用者觸發。

教師填入未送出的題文、選項與規則，學生填答案及下注：同活動切work不改內容或requestId。改phase、換活動、切角色、退組、登出及延遲回應，必須隔離草稿、撤銷私有顯示並拒絕不合法操作；不能靠hidden按鈕作安全證據。

## 負載（已擴充，執行前重建trace）

先執行 `npm.cmd test -- apps/web/src/ui-workspace-trace.test.tsx`，產生對應目前產品來源版本的trace，再跑兩個profile。若只想在本機查看頁面，使用 `npm.cmd run dev`，依終端顯示的網址開啟；這會使用你原本的本機設定。

```powershell
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
```

保留009資料集（seed009、100場×10單位×2子題、10組）。40端三輪至少15秒，原送答外加8摘要GET/秒；80端兩輪各60秒，原送答160次/秒外加16摘要GET/秒及原有輔助讀取；退載5秒連續探測。010增加前端每3秒切一個合法work、循環10次的請求軌跡測試，先證明切頁沒有多餘請求，再將該軌跡與原有GET／送答混合測試對照；不得為UI增加伺服器寫入或把原送答換成導航要求。

runner現已支援--ui-trace；不帶參數仍只證明原基線，不能宣稱010聯合通過。記錄送答與摘要分別p95、超量拒絕、恢復時間、已接受收件順序與總分一致；這不是40／80台實體瀏覽器證據。

## 真實畫面與人工驗收（未執行）

1. npm.cmd run dev，依終端顯示網址開啟；測試老師、助教、普通學生、具有其他教學資格的學生及原管理員。
2. 依page-differences的UI-01至UI-14，同角色／階段／資料在1280×800、390×844、360×800逐項截圖，記錄目標配置、保留差異及結果。不能只有程式閱讀截圖。
3. 老師走手動／學習單建立→設定→編題→開始→批改→結果→更多工具；學生走課程→活動→題組交卷→結果／報告；再檢查舊入口與歷史活動。
4. 以鍵盤完成導覽、目錄及帳號選單開關、取消視窗，確認焦點回復、隱藏panel不可聚焦、頁面無水平溢出且表格可局部捲動。
5. 老師端＋至少兩組獨立學生端，另用真實手機、投影與既有Azure環境核對。老師私有批改不投影，公用投影仍依原授權欄位顯示。
6. 需要真實Google匯入／寫回時只依原安全流程及測試副本；010不重設授權、目的地或格值保護，不以模擬結果代勾。

## 證據紀錄格式

後續acceptance.md逐項記：UI-ID／FR／US、版本與角色、資料與畫面尺寸、完整操作或指令、預期、實際結果、截圖或測試證據、通過／失敗／未執行。兩組共同確認獨立一欄保持待確認，人工未執行不能標完成；原009 T027等狀態不動。

## U1／U2／U3驗證補充（已自動驗證；真人未執行）

1. 先按 [工具矩陣](contracts/tool-permissions.md)逐列驗證owner／TA／student與phase；特別記錄路由可過但最終快照拒絕、他人批次不可復原及唯讀同步不能寫入。
2. 按 [請求生命週期](contracts/request-lifecycle.md)跑同owner切頁、cold GET去重、寫入後換頁／換owner／撤權及unknown查核；資料與導航兩種generation分開斷言。
3. 執行T035的ui-workspace-trace測試後生成test-results/ui-alignment/trace.json；按 [聯合驗證契約](contracts/load-validation.md)核對8情境、固定fixture與來源雜湊，再跑上方兩個--ui-trace負載命令。manifest缺漏、失敗、來源變動均拒絕010通過。
4. 驗收同時記B／N分類計數、manifest／appRevision雜湊、兩個profile實際結果；缺前端證據即使舊負載成功也不能稱010聯合通過。不得代勾真人手機、投影、Azure或共同確認。

## 2026-11-27 實作紀錄

依010任務實作導覽、課程卡片、老師五工作區及學生資訊順序，保留原權限、資料owner、歷史版次、計分與寫回端點。正常、邊界、相容與請求／負載證據見[acceptance.md](acceptance.md)。T033、T039及共同確認未完成；沒有部署。T035的8情境軌跡獨立在ui-workspace-trace.test.tsx，原生命週期邊界仍在ui-workspace-lifecycle.test.tsx。
