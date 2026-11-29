# 課堂搶答系統

老師可以在課程內建立搶答活動，學生使用 Google 帳號加入課程小組。臨時活動也可用六位活動代碼加入。活動支援簡答、單選、多選與題組，可逐題開放或全題同時開放，並搭配押注、搶答加分、批改與排行榜。老師也能匯入 Google Sheets 學習單，依關題及判定結果將答案寫回原格。

## 功能與操作文件

| 想完成的事 | 從哪裡開始 |
| --- | --- |
| 設定教師資格、建立課程、管理助教與課程小組 | [帳號與課程驗收](specs/008-course-accounts/acceptance.md) |
| 建立活動、讓學生加入、開題、收件與公布結果 | [師生操作與整合驗收](specs/001-classroom-buzzer-flow/quickstart.md) |
| 從「我的課程」進入活動、作答並返回同一門課 | [學生課程導覽](specs/011-course-activity-navigation/quickstart.md) |
| 預覽和匯入單題或題組學習單、核對題文與原答案格 | [題文匯入指南](specs/012-sheet-question-text/quickstart.md) · [學習單格位規則](specs/001-classroom-buzzer-flow/contracts/guided-notes.md) |
| 設定押注、搶答順位和最低分優先 | [課堂計分與優先規則](specs/007-openspec-parity/quickstart.md) |
| 查看本組各場已公布得分與課程總分 | [學生課程成績](specs/009-student-course-summary/quickstart.md) |
| 設定 Azure、Google 登入與持久化資料 | [雲端部署指南](specs/005-online-deployment/quickstart.md) |

## 開發進度

專案使用 React、Vite 和 TypeScript 建置前端，後端使用 Fastify 與 SQLite。開發過程以 SpecKit 維護需求、實作計畫、任務與驗收證據。PlantUML 組件圖、類別圖與時序圖收在 [diagrams](diagrams/)，共用開發規則見[專案憲章](.specify/memory/constitution.md)。

學生課程導覽（011）與學習單題文匯入（012）已接通主要流程，分別有本機測試紀錄。完整負載回歸及各功能的人工驗收狀態請查閱[課程導覽驗收](specs/011-course-activity-navigation/acceptance.md)與[題文匯入驗收](specs/012-sheet-question-text/acceptance.md)。

## 測試與驗收

```sh
npm run typecheck
npm test
npm run test:integration
npm run build
npm run test:load -- --profile=classroom
npm run test:load -- --profile=overload
```

負載條件、師生隔離與 Sheets 讀寫案例見[整合驗收指南](specs/001-classroom-buzzer-flow/quickstart.md)。

## 常見問題

- **登入後還看不到教師功能**　請確認目前登入的 Google 帳號已由管理員授予教師資格。僅有助教資格的帳號依所屬課程的助教權限操作。[帳號與課程驗收](specs/008-course-accounts/acceptance.md)
- **學生要用課程代碼還是活動代碼**　課程代碼用於建立或加入課程小組。完成組籍後從「我的課程」選活動。獨立活動則使用六位活動代碼。[學生課程導覽](specs/011-course-activity-navigation/quickstart.md)
- **學習單有答案格，題文卻是空白**　請在準備頁先預覽題號、題文和答案格，確認來源表有可辨識的題文欄。舊表只有格位時，可回題目編輯補上文字。[題文匯入指南](specs/012-sheet-question-text/quickstart.md)
- **試算表沒有寫回答案**　先確認目標格對應、試算表寫入權限，以及題目是否已關閉並完成所需判分。若表格在匯入後被外部修改，系統可能停止寫回以保護原資料。[學習單格位規則](specs/001-classroom-buzzer-flow/contracts/guided-notes.md)
