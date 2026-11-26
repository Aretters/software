# Implementation Plan: 學生課程頁本組成績摘要

**Branch**: `main`（沿用現有 checkout） | **Date**: 2026-11-27 | **Spec**: [spec.md](spec.md)
**Constitution**: 2.2.0 | **Status**: 功能已實作；實際證據見acceptance.md，共同確認與人工驗收未完成。

## Summary

只完成比較表第4項：學生在課程頁直接看本組各活動參與狀態、已公布得分與課程總分。以三張既有 PlantUML 圖為主要藍圖，沿用 Google 帳號、現行課程組籍、activity_group 參加紀錄及課程排行榜相同的已公布計分來源。不新增資料表、不重算歷史分數、不觸發 Google 寫入。

## Technical Context

- **Language/Version**: TypeScript 5.9；Node.js 24.x（依 package.json）。
- **Primary Dependencies**: Fastify 5、better-sqlite3 12、React 19、Vite 6；沿用既有樣式。
- **Storage**: 現有 SQLite 單寫入者與 courseOperation 交易；無 migration。
- **Testing**: Vitest 5、jsdom；HTTP／資料庫整合與 React 畫面測試；既有負載工具。
- **Target Platform**: 本機與既有雲端 Node 服務，桌面及手機瀏覽器。
- **Project Type**: 既有前後端 monorepo 的唯讀功能擴充。
- **Performance Goals**: 保留40端三輪、送答 p95 ≤2秒；80端每秒160次兩輪各60秒，退載5秒內恢復。混入摘要讀取後仍不得遺失或錯排已接受答案。
- **Constraints**: 每次重驗現行組籍；只讀本組已公布部分；不改其他角色與活動規則；不新增輪詢或外部 I/O。
- **Scale/Scope**: 單一課程詳細頁與既有 GET 回應；集合式查詢，不按活動逐筆發查詢。以多活動、多題組資料驗證，不新增產品數量上限。

## Constitution Check

| 原則 | 設計前 | 設計後與依據 |
|---|---|---|
| I 共同一致與追溯 | 通過設計門檻 | FR-001–009 對應下列驗證矩陣；共同確認尚未完成，不宣稱共同交付 |
| II 權限與相容 | 通過 | 可信帳號→現行組籍→固定 groupId；保留教學帳號排行榜限制，不升版舊活動 |
| III 計分一致 | 通過 | 讀取 persisted component 與 published unit，沿用既有課程總分口徑；不重新配4／2／1、不按子題複製單位分數 |
| IV 安全寫回 | 通過 | 不讀取憑證、不增加外部授權或 Google I/O，保留現有寫回保護 |
| V 可重現驗收 | 通過設計門檻 | quickstart 定義正常、邊界、隱私、相容、負載；執行與人工確認仍待實作階段 |
| VI 圖表優先 | 通過 | 三圖映射如下；PNG 沿用已生成產物，實作後仍須圖碼驗證 |
| 安全與輸入 | 通過 | 課程 ID 只作綁定查詢，非法或無權維持404；不接受客戶端指定身分或組別作授權；錯誤不含私有資料 |

沒有需豁免的憲章衝突。設計門檻通過不代表測試、共同確認或交付驗收完成。

## Phase 0 — Research

見 [research.md](research.md)。已決定參加判定、已公布分數來源、附加回應格式、快照一致性與更新策略；無待釐清的設計阻塞。

## Phase 1 — Design

### 後端

在既有 `course-detail` 學生分支增加 `mySummary`，教師／助教回應維持現狀。規劃純讀 helper `apps/server/src/courses/student-course-summary.ts`，只接收已驗證 courseId、groupId。於現有同一資料庫交易讀取成員、活動、參與與公布資料，避免改判中讀到不同時間的逐場與總分。

活動清單仍沿用原 rowid DESC 順序。以集合聚合依活動分組：activity_group 決定參加；published_unit_state 決定是否已有公布單位；score_component_state 經 unit_membership 與 published_unit_state 連接，只加總本組已公布 wager_score、speed_score。不要直接連接多個一對多來源造成乘積，應分開聚合後合併。沿用既有分數錨點，題組不得額外乘上子題數。

已參加且有公布單位但本組無提交時，已公布分數為0；尚無公布單位為待公布。暫定標記只取本組已公布分數的 provisional_reason，不查未公布判定。總分只加總 published 條目；未參加及待公布不貢獻分數。

使用 activity_course、course_membership_current 及相關主鍵；檢查 query plan，避免 N+1。不要為摘要計算整份排行榜；既有排行榜路徑與權限保持原狀。

### 前端

在 Courses.tsx 既有活動清單內加入參與與成績欄，避免重複兩套活動列表；小組卡加入課程已公布總分及「更新成績」按鈕。可將呈現抽成 StudentCourseSummary.tsx，資料仍由同一次 course-detail 請求取得。

載入顯示狀態，空課程顯示尚無活動／總分0。更新中禁重複送出；取得失敗隱藏成績並提示重試，不將 undefined 當0。以請求序號與 role/courseId／目前頁面狀態限制回應套用：切課、返回、登出、退組時使舊請求失效；401清除帳號與摘要、404清除課程摘要。網路錯誤不顯示舊資料為最新。重新取得的 membershipId 決定目前小組，不將舊組歷史搬到新組。

### 圖表對照

| 藍圖 | 對應設計 |
|---|---|
| [組件圖](../../diagrams/student-course-summary-components.puml) | Courses → 現行權限邊界 → 純讀摘要 → 既有資料 |
| [類別圖](../../diagrams/student-course-summary-classes.puml) | CurrentCourseMembership、Participation、PublishedActivityScore → mySummary 的 DTO |
| [時序圖](../../diagrams/student-course-summary-sequence.puml) | 開啟／更新→重驗組籍→同交易讀取→回傳；失效拒絕與改判後再讀 |

圖中的 loading／error 是前端狀態，不存入資料庫；概念類別與 DTO 欄位映射見資料模型。既有 PNG 與上述來源同名同目錄。

## Project Structure

```text
specs/009-student-course-summary/
  spec.md
  plan.md
  research.md
  data-model.md
  contracts/http.md
  quickstart.md
  checklists/requirements.md
  tasks.md                       # 後續 speckit-tasks 已產生，實際進度見tasks及acceptance
apps/server/src/courses/
  courses.ts                     # 預計增加學生分支摘要
  student-course-summary.ts      # 預計新增純讀 helper
apps/web/src/courses/
  Courses.tsx                    # 預計整合更新與請求失效保護
  StudentCourseSummary.tsx       # 預計新增純呈現元件
apps/web/src/student-course-summary.test.tsx  # 預計新增
 tests/integration/student-course-summary.test.ts # 預計新增
 tests/load/run.ts               # 預計接入既有負載情境
```

沿用現有 HTTP／worker／SQLite 架構，不新增服務或身分系統。

## 驗證與需求對照

| 規格 | 待實作驗證 |
|---|---|
| FR-001、003、004 | +5、−2、0、待公布、未參加混合案例總分3；空課程0；持續活動的公布小計、暫定標記與題組不重複 |
| FR-002、006 | 任一組員正式進入即參加；未進入只有課程組籍不算；同名跨課、退組、換組、新組員查看原組歷史 |
| FR-005 | 未公布改判不得改摘要；匿名／過期401、無組籍404；偽造 groupId 無效；教學帳號限制保留 |
| FR-007、008 | 改判／復原／刪除後手動更新；載入、錯誤、重試、切課競爭與退組舊回應不可顯示 |
| FR-009、SC-004 | 教師／助教與各舊版回歸；資料庫讀前後無變更、外部寫入0；40／80端混合負載 |

## Complexity Tracking

無豁免。沒有新資料庫、計分器、排程、外部服務或持久化快取。

## 範圍與共用編號（2026-11-27修訂）

使用者再次確認：只把比較圖片第4項「學生的課程頁」改為另一組的形式，逐場顯示本組是否參加、各場已公布得分與課程已公布總分。其他第1、2、3、5、6、7項均不開發；不修改原計分、活動規則或Google寫回。

本功能新增範圍識別為 **[009-ROW4]（暫定，待兩組確認共同編號）**，不得假稱既有共用E編號。保護及相容關聯沿用 **[F-02]** 組別歸屬、**[F-12]** 學生結果呈現、**[F-13]** 角色與資料隔離；這些是既有行為的保護對照，不表示核心清單已包含課程總分。所有009任務以[009-ROW4]標註，提交與PR須沿用該暫定識別及相關核心編號；取得共同編號後同步對照。共同確認狀態仍待確認，不能共同啟用或宣稱交付完成。


US1必須同時完成本組與課程暫定標記及進行中小計，通過後才稱可獨立驗證；US3只負責之後更新、競態與狀態改變。負載資料與混合速率以 [驗收指南](quickstart.md) 的「可重現混合負載定義」為唯一設計基準。
