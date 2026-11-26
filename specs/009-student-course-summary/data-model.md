# 009 資料模型

## 持久資料

不新增表或 migration。CurrentCourseMembership 對應 course_membership（left_at IS NULL）與同課 course_group；GroupActivityParticipation 對應 activity_group 的 (activity_id,id)；PublishedActivityScore 對應既有 score_component_state、unit_membership、published_unit_state。活動以 activity.course_id 限定課程，不用組名推定關聯。

## 回應 DTO

新增學生 course-detail 的 mySummary：

| 欄位 | 型別 | 規則 |
|---|---|---|
| membershipId | string | 與 myGroup.membershipId 相同，由可信組籍查出 |
| groupId | string | 與 myGroup.groupId 相同，僅目前有效固定小組 |
| publishedTotalScore | integer | activities 中 published 項目的 totalScore 加總，可負數，空課程為0 |
| provisional | boolean | 任一 published 項目 provisional 為 true 即 true |
| activities | ActivityScore[] | 每個本課活動恰一筆，與既有 activities 同順序、同 activityId 集合 |

ActivityScore：

| 欄位 | 型別 | 規則 |
|---|---|---|
| activityId | string | 對應原活動清單的名稱與階段 |
| participated | boolean | 本組 activity_group 紀錄存在 |
| publication | not-participated / unpublished / published | 三態互斥 |
| wagerScore / speedScore / totalScore | integer 或 null | published 時均為整數，totalScore=wagerScore+speedScore；其他狀態全部 null |
| provisional | boolean | 僅本組已公布分數有 provisional_reason 才 true；其他狀態 false |

活動名稱／階段沿用原 activities，避免維護兩份來源。載入、錯誤、更新中屬前端狀態，非 DTO 或資料表。

## 狀態與一致性

- 無參加紀錄→not-participated，畫面「未參加／—」。
- 有參加、無公布單位→unpublished，畫面「已參加／待公布」。
- 有參加、有公布單位→published，無本組分數列時以0呈現；進行中標「已公布得分」。
- 改判／復原後重新讀取既有公布來源；不由摘要產生分數修訂。
- 刪除活動後新快照不含該活動，總分同時排除。
- 退組使原權限失效；加入新組讀新 membershipId／groupId，不移轉原組成績；加入同組可看該組歷史。
- 成員、活動清單、參與、分數與總和須在同一既有交易邊界內完成，不能以不同請求拼接。

舊活動不補造參加或分數、不升版；沿用既有課程已公布口徑，缺乏已公布分數來源不得從其他帳本推算。

## 範圍識別

[009-ROW4] 暫定新增範圍，待共同確認；只處理圖片第4項。保護關聯為[F-02]、[F-12]、[F-13]，不改既有規則。
