# 003 驗收紀錄

日期 2026-11-19。Node.js v24.22.1，Windows，Vitest 5.1.0。所有自動化使用隔離暫存 SQLite、測試帳密及假 Google client；未開啟正式課堂資料庫，未修改真實 Google 表格。

## 自動化指令與結果

使用本機 Codex 隨附 Node 24 的目錄置於 PATH 前方後，在專案根目錄執行。

| 指令 | 實際結果 |
| --- | --- |
| npm.cmd run typecheck | 通過，server/web 型別檢查皆成功 |
| npm.cmd run build | 通過，37 模組，正式網頁產生成功 |
| npm.cmd test | 24 檔案、54 測試通過，0 失敗 |
| npm.cmd run test:integration | 19 檔案、47 測試通過，0 失敗；已包含於完整測試數，不相加 |
| npm.cmd run test:load -- --profile=classroom | 40 用戶、10 組、3 輪，每輪接受 10、重複拒絕 30；p95 為 42/40/34 ms |
| npm.cmd run test:load -- --profile=auth | 32 個獨立來源註冊並行 40 學生；註冊成功 10、429 限制 22；學生接受 10、重複 30；限制後恢復成功 |
| npm.cmd run test:load -- --profile=overload | 80 用戶、每秒 160 次、兩輪各 60 秒，各 9600 次；每輪 201=80、409=3577、413=418、429=5525；p95=5 ms，恢復輪於 571 ms 恢復 |

OAuth loopback 測試起初被執行環境阻擋本機連線（EACCES），允許本機測試連線後全部通過。OAuth 測試未連 Google，沒有使用真實憑證。

## 需求與測試對照

| 範圍 | 預期 | 實際證據 |
| --- | --- | --- |
| FR-001–003、SC-001 | 合法註冊後回登入；格式錯誤、重複及並發拒絕 | teacher-registration、teacher-auth、teacher-session 通過；姓名 1/40、帳號 3/32、密碼 8/128、Unicode 和空白密碼正常，越界、未知欄位、確認不符拒絕 |
| FR-004–006、SC-002/003 | 具名建立、十次重送只一筆 | named-activities 後端及 React DOM 測試通過；空白/81 字/控制字元/非法 UUID/指定他人 owner 拒絕；同鍵異內容 409、不同老師互相獨立 |
| FR-007、SC-004 | 兩老師隔離、學生拒絕 | activity-ownership 與 session 測試通過；view/start/end/import/export 越權 404 且外部呼叫 0；登出與過期拒絕；外部匯入期間登出或階段變動不提交 |
| FR-008 | 原匯入/作答/結果不退步 | prepare-flow、prepare-auth、live-flow、submission-contract、end-results、Sheets 原有整合測試通過；未匯入不能開始，同組及他組答案可見性正確 |
| FR-009 | 密碼/Google/會話隔離 | onboarding-secrets、teacher-sheets-isolation、sheets-oauth 通過；僅 Set-Cookie 可含會話 token，資料庫只存 token hash；callback 發起會話失效時不交換或保存 Google token |
| 遷移與舊資料 | 原老師安全認領、答案格位保留 | onboarding-migrations、legacy-teacher 通過；三階段舊庫升級、重啟、checksum、回滾、延後加入獨立 migration、自動 SQLite 一致備份通過；新註冊者不能認領 |
| FR-010 | 正常/邊界及負載可重現 | 上述指令全通過；人工未完成項目另列 |
| SC-005 | 實際畫面建立後 ≤2 秒連續三次 | 實際 HTTP 建立為 7/6/5 ms；React DOM 流程通過。實際瀏覽器畫面未量測，因此 SC-005 整項仍待人工驗收 |

另以暫存資料庫啟動 main.ts，老師 4197、學生 4198，實際 HTTP 驗證 GET /teacher、註冊、登入、建立三活動、本人列表、登出及重放 401，全數通過。測試服務已關閉，其獨立暫存資料已清除。此結果不等於真實瀏覽器或 Google 線上驗收。

## 圖碼一致性

三張 teacher-onboarding 圖已更新並以 PlantUML 1.2026.10 CLI 產生 PNG，結束碼 0；逐張視覺檢查可讀。

| 圖表責任 | 程式對照 |
| --- | --- |
| 老師入口、註冊後登入 | apps/web/src/teacher/Auth.tsx、Prepare.tsx |
| 身分、會話與運算限制 | apps/server/src/http/teacher-auth-routes.ts、auth/session.ts、auth/password.ts、admission/auth-limits.ts |
| 活動及建立操作 | activity/prepare.ts、auth/activity-owner.ts、db/003-teacher-onboarding.sql |
| 個別老師的 Google 記憶體授權 | sheets/teacher-clients.ts、oauth.ts、import-route.ts、export-route.ts |

CLI 使用已安裝的 Adoptium Java 21，參數為 `-Djava.awt.headless=true -jar <暫存工具目錄>/plantuml-current.jar -charset UTF-8 "<專案>/diagrams/teacher-onboarding-*.puml"`。工具放於暫存目錄，未納入版本控制。

## 尚未完成的必要人工驗收（T027）

- 真實 Google 帳號在網頁授權、兩份實際講義讀取、原同意的單題版寫回讀回與還原。已由本人以兩支手機完整走完流程並完成驗收（記錄日期 2026-11-29，依本人回報；詳細日期與三次連測的實際數值未另行留存）。
- 兩位老師獨立瀏覽器設定檔、至少兩組學生及實體手機，確認畫面同步、隔離與三次畫面 ≤2 秒。已由本人以兩支手機完整走完流程並完成驗收（依本人回報）。
- 另一組確認自助註冊、活動名稱、每老師管理自己的活動、學生依代碼和組名加入不變。目前未確認（本人回報未提及另一組確認），不宣稱已通過。

內建瀏覽器工具初始化失敗，錯誤為找不到 kernel assets 路徑（os error 3）；無法完成實際畫面檢查。此為工具啟動失敗，與伺服器 HTTP 驗證結果分開。

002 下注與優先權尚未實作或驗收，本次未變更其任務狀態。

整體為程式及自動化完成、27/28 任務完成，T027 待人工及跨組驗收，不標記完整交付。
