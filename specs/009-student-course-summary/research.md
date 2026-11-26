# 009 研究與決策

**日期**：2026-11-27。依目前 checkout 的實作與憲章2.2.0研究；不是已實作結果。

## 1. 參加紀錄

- **Decision**：以本課固定 groupId 對應 activity_group 的存在判定參加。
- **Rationale**：courses.ts 的 enter-activity 在任一組員正式進入時建立此紀錄；course_session、identity_membership 為個人工作階段或身分資料，退組／登出後可能消失。
- **Alternatives considered**：個人答案會漏掉未作答組員；只有 course_membership 會錯算全課活動均參加；組名不能作跨課身分。

## 2. 公布分數與暫定

- **Decision**：與 courseLeaderboard 相同，從 score_component_state 經 unit_membership 連至 published_unit_state；依本組及活動聚合。published existence 與本組 score sum 分開計算；本組已公布 provisional_reason 決定暫定標記。
- **Rationale**：避免未關題判定洩漏，保留改判、負分、題組錨點與舊活動原有結果；已參加未送答仍可在公布後顯示0。
- **Alternatives considered**：讀總帳全量或重新計算速度名次會混入未公布內容；從結果頁最終得分取值會漏掉進行中已公布小計；只查分數列無法區分0與待公布。

## 3. 介面與一致性

- **Decision**：延伸既有 GET /student/courses/:courseId，新增 mySummary。每次在現有 courseOperation 交易內重驗組籍，整包回傳；無 migration 或新 endpoint。
- **Rationale**：沿用角色 cookie、private/no-store 及相同時點活動清單，避免雙請求讀出不同小組或改判版本。
- **Alternatives considered**：分開摘要 endpoint 多出競態與授權面；允許客戶端 groupId 容易誤用；全課全組資料送前端再過濾違反資料最小化。現有合法排行榜依原權限獨立保留。

## 4. 更新與效能

- **Decision**：進頁及手動更新重新讀取；請求序號與頁面／角色脈絡保護回應。集合式讀取利用 activity_course、course_membership_current 與既有複合主鍵，無 N+1。
- **Rationale**：規格不要求背景推送；維持既有收件資源，並讓改判／復原／刪除的顯示與新查詢一致。
- **Alternatives considered**：長輪詢增加負載；持久快取需另設失效政策；新資料表會造成與正式來源分歧。本輪不新增索引，實作時以查詢計畫及負載結果確認。

所有設計未知事項已解決；共同確認、真人驗收與實作測試仍待完成，不以研究結論代替。

## 範圍識別

[009-ROW4] 暫定新增範圍，待共同確認；只處理圖片第4項。保護關聯為[F-02]、[F-12]、[F-13]，不改既有規則。

## 分析修訂決策

- **Decision**：暫定[009-ROW4]與已知核心保護關聯分開；US1即含暫定呈現；混合負載採原基線外加摘要8／16次每秒。
- **Rationale**：不虛構共同編號，故事能獨立驗證且負載可重現。
- **Alternatives considered**：猜測E編號、把暫定留待後續故事、以摘要替換原160次基線，皆無法滿足追溯或驗收目的。共同確認仍未取得。
