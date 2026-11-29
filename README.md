# 課堂搶答系統

讓老師建立課堂活動、即時收件與批改，讓學生以小組為單位作答並查看結果。支援本機展示與 Azure 雲端部署。

## 主要功能

- **老師端**：從「我的課程」建立課程活動，也可在「活動管理」建立獨立活動。支援手動出題、匯入 Google Sheets 學習單、逐題開放或全題同時作答。
- **學生端**：從「我的課程」選課與加入活動，或使用六位活動代碼加入獨立活動。可查看本組作答狀態、已公布成績與課程排行榜。
- **搶答與計分**：支援題組整組交卷、0–3 分押注、答對順位加分、逐題優先作答及課堂聊天室。
- **結果與試算表**：老師可批改及改判、查看活動結果並匯出 CSV。學習單匯入可預覽題號、題文與答案格。第 2 版匯入活動依關題和判定結果寫回原答案格。
- **帳號與權限**：支援 Google 登入、課程助教與管理員授予教師資格。各角色依既有授權使用功能。

## 快速示範

1. 老師建立活動，輸入題目或在準備頁預覽並匯入 Google Sheets 學習單。
2. 學生選擇課程活動，或用獨立活動的六位代碼加入。
3. 老師開始活動並開放題目。學生作答送出，老師關題後批改。
4. 老師結束並公布結果。學生查看本組成績，老師可查看結果或下載 CSV。

## 測試

```sh
npm run typecheck
npm test
npm run test:integration
npm run build
npm run test:load -- --profile=classroom
npm run test:load -- --profile=overload
```

## 專案結構

| 目錄 | 用途 |
| --- | --- |
| `apps/web/` | React、Vite 與 TypeScript 前端 |
| `apps/server/` | Fastify 與 SQLite 後端，處理活動、計分與 Google Sheets 串接 |
| `tests/` | Vitest 整合測試、測試資料與負載測試 |
| `specs/`、`diagrams/` | SpecKit 規格、計畫、任務、驗收紀錄與 PlantUML 圖 |

開發紀錄可查閱[專案憲章](.specify/memory/constitution.md)、[011 課程作答驗收](specs/011-course-activity-navigation/acceptance.md)及[012 題文匯入驗收](specs/012-sheet-question-text/acceptance.md)。
