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
