# Implementation Plan: 課堂搶答系統核心流程

**Branch**: master（實際 Git 分支；Spec Kit 功能識別 001-classroom-buzzer-flow） | **Date**: 2026-11-16 | **Spec**: [spec.md](spec.md)

## Summary

單機架設一套課堂服務：老師以預先授權帳號操作，學生使用手機瀏覽器輸入活動代碼與組名；後端集中收件與判定，並在活動結束後由老師確認寫回原 Google Sheet。

## PlantUML 設計藍圖

| 圖表 | 設計對應 |
| --- | --- |
| [組件圖](../../diagrams/classroom-components.puml)（[PNG](../../diagrams/classroom-components.png)） | 老師與學生入口連至同一伺服器。權限驗證、階段與結果、容量與收件順序、Sheets 讀寫各自對應服務組件。 |
| [類別圖](../../diagrams/classroom-classes.puml)（[PNG](../../diagrams/classroom-classes.png)） | 活動、組別、學生會話、可作答題、提交、逐題結果及寫回紀錄對應資料模型。子題使用獨立題目識別。 |
| [時序圖](../../diagrams/classroom-sequence.puml)（[PNG](../../diagrams/classroom-sequence.png)） | 驗證匯入、加入、開始、收件、結束、寫回順序，以及老師投影的三個階段。 |

## Technical Context

- **Language/Version**：TypeScript strict；Node.js 24 LTS；相容版本及 lockfile 由實作記錄。
- **Primary Dependencies**：React、Vite、Fastify、better-sqlite3、Google 官方 Node Sheets 用戶端及 OAuth 用戶端；npm workspaces。
- **Storage**：單機本機磁碟 SQLite WAL；套用 schema migration；測試各用獨立暫存資料庫。
- **Testing**：Vitest 單元與整合，原生 Node 測試負載驅動器，桌面與手機真實瀏覽器驗收。
- **Target Platform**：老師端用主機 loopback；學生手機經可互通的可信區網連線。無公開部署需求。
- **Project Type**：單一 Node 程序及資料庫、兩個 HTTP 監聽介面；React 靜態頁同源呼叫對應介面。
- **Performance Goals**：SC-002 同步 ≤2 秒、SC-007 正常尖峰第 95 百分位 ≤2 秒、SC-008 退載後 5 秒內可再收件。
- **Constraints**：F-01～F-15、NFR-001；不納入 E-01～E-11；Sheets 不在收件路徑。
- **Scale/Scope**：單一活動展示；40 學生端正常尖峰、80 端以上隔離壓測。

## Google Sheets 授權與驗收

1. 從專案根目錄啟動服務，由伺服器依 `SHEETS_OAUTH_CLIENT_PATH` 讀取本機 `credentials/google-oauth-client.json`，驗證為 Google Desktop app 用戶端。檔案排除於 Git，憑證內容不進程式碼、前端或日誌。
2. 在老師電腦由本機授權命令開啟系統瀏覽器。使用授權碼流程、S256 PKCE、隨機 state 及短期的 `127.0.0.1` 回呼。本人使用能編輯測試副本、已列為測試使用者的 Google 帳號登入並同意。老師登入搶答系統仍獨立驗證。
3. 這次讀寫驗收使用 Sheets 讀寫 scope。授權與權杖交換只在本機執行。權杖限該驗收程序記憶體，程序結束後下次須重授權。應用另外用 `SHEETS_ALLOWED_SPREADSHEET_IDS` 限制所有讀寫，該白名單屬於本專案的限制，Google 同意畫面授予的 scope 可涵蓋帳號有權存取的其他試算表。
4. 先對單題版與題組版執行唯讀檢查，比對各 6 個 `questionNo` 與答案格。兩份都通過後，才在老師指定的可寫測試副本執行結束狀態的寫回驗收、讀回確認與測試資料復原。OAuth 詳見[授權與驗收契約](contracts/guided-notes.md#google-sheets-oauth)，操作詳見[驗收指南](quickstart.md#google-sheets-oauth-驗收)。

## Constitution Check

| 原則 | 規劃前與設計後核對 |
| --- | --- |
| I 共用基線 | 通過：契約追溯 F-01～F-15；兩組交叉核對列為交付門檻。 |
| II 權限與階段 | 通過：伺服器按角色投影，學生介面沒有老師路由；活動版本驅動更新。 |
| III 公平判定 | 通過：單機有界 FIFO、資料庫交易及唯一約束；開始、送答、結束同一序列。 |
| IV 跨版面寫回 | 通過：由版面訊號辨識，歧義拒絕；只向原表已核對目標格批次寫入。 |
| V 可重現驗收 | 通過：正常與邊界測試、40/80 端、實機與雙組交叉驗收均有門檻。 |
| VI 圖表生成 | 規劃前已核對三份 PlantUML 與 PNG。設計後已將組件、實體和時序對應到契約與驗證指南。實作完成後須依指南記錄程式碼與圖表的比對結果。 |

執行環境提供機敏設定與 OAuth 檔案路徑。使用者指定的 Google 用戶端 JSON 是本機供應商設定檔，由該路徑載入並排除於 Git。權杖限程序記憶體；不得記錄密碼、Cookie、活動代碼、答案內容或完整輸入。負載只打測試服務，外部 Sheets 以測試替身隔離。上述通過為設計審查，不表示已通過實測。

## Project Structure

### Documentation (this feature)

- [技術研究](research.md)
- [資料模型](data-model.md)
- [HTTP 介面契約](contracts/http.md)及 [Guided Notes 契約](contracts/guided-notes.md)
- [驗證指南](quickstart.md)
- [收件排程補充圖](architecture.puml)及[兩份範本答案格基線](../../tests/fixtures/guided-notes/expected-mapping.json)

### Source Code (repository root)

```text
package.json
apps/web/src/        # teacher、student 共用前端，按入口分角色
apps/server/src/     # auth、activity、admission、sheets、http
apps/server/db/      # SQLite migrations
tests/fixtures/      # 共用去識別化學習單及預期格位
tests/integration/  # 權限、交易、寫回替身
tests/load/         # 專案內測試伺服器與合成流量及斷言
```

**Structure Decision**：同一 Node 程序共享活動服務與寫入排程。老師介面只綁 127.0.0.1；學生介面預設同為 loopback，展示時才綁指定區網 IP。開課前核對網路互通、老師帳號與測試表權限。

## Complexity Tracking

無例外。開工前由兩組核對共用學習單、排序、同組重送及驗收條件；兩份 Google Sheets 範本的 XLSX 答案格已逐題核對。兩組已確認 T003 的共用講義標記及活動代碼分組規則。線上讀寫權限和格位另於整合驗收確認。
