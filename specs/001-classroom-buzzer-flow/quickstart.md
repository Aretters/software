# Quickstart

以下為整合驗收指南。使用 Node.js 24，從專案根目錄執行。

1. 準備 Node.js 24、老師帳號的伺服器端雜湊設定、兩份 Guided Notes 測試表及原表編輯權限。僅以環境變數提供設定；允許的表 ID 獨立配置。確認老師與學生設備可互通；使用可信區網及測試資料，不公開轉送 LAN 服務。
2. 從根目錄使用下列命令。展示預設老師 http://127.0.0.1:4173，學生 http://主機區網IP:4174；不用手機時兩者可皆用 loopback。展示前先從兩支手機打開學生網址，確認防火牆與 Wi-Fi 互通。
3. 用老師登入、匯入、取得活動代碼並交給學生；兩組學生加入後依序開始、同題送答、結束、查看結果、寫回。用兩份版面比對題數及所有原表正確目標格；角色拒絕、重送、同時送答、Sheets 拒絕／逾時與新舊階段邊界均須驗證。見 [HTTP 契約](contracts/http.md)、[Sheets 契約](contracts/guided-notes.md)。

```powershell
npm.cmd ci
npm.cmd run dev
npm.cmd run test
npm.cmd run test:integration
npm.cmd run test:load -- --profile=classroom
npm.cmd run test:load -- --profile=overload
```

啟動前可在同一個 PowerShell 視窗設定老師帳號。以下命令只把雜湊交給服務，臨時密碼輸入不顯示於終端。

```powershell
$env:TEACHER_USERNAME = Read-Host '老師帳號'
$env:CLASSROOM_PASSWORD_INPUT = Read-Host '老師密碼' -MaskInput
try {
  $env:TEACHER_PASSWORD_HASH = node -e 'const c=require("node:crypto");const s=c.randomBytes(16);process.stdout.write("scrypt:"+s.toString("hex")+":"+c.scryptSync(process.env.CLASSROOM_PASSWORD_INPUT,s,64).toString("hex"))'
} finally {
  Remove-Item Env:CLASSROOM_PASSWORD_INPUT -ErrorAction SilentlyContinue
}
npm.cmd run dev
```


負載命令須自行啟動 loopback 隔離測試服務與暫存 SQLite、使用合成會話及 Sheets 替身：

- classroom：1 老師＋40 學生（10 組×4），3 輪各用未作答題目，實際送出窗 ≤1 秒；每輪 10 次受理、30 次重覆拒絕，p95 ≤2 秒，開始／結束及進度亦 ≤2 秒。
- overload：至少 80 個會話，預設目標 160 次／秒持續 60 秒，混入超大答案；獨立恢復、結束兩輪。確實觀察到容量 429/503；不重啟、查核已受理筆數與順序；恢復輪在退載後 5 秒內讓尚未作答的組別提交，結束輪於尖峰中能結束且不接受後續提交。
- 記錄執行命令、日期、主機、網路、資料集、送出窗與實際速率、p95、回應分布、未送出／逾時、恢復時間、程序存活與資料庫不變量。產生器未送出的請求不可冒充伺服器拒絕。兩組核對共同 F-01～F-15、正常與邊界覆蓋；必要測試未通過不得標記完成。

## Google Sheets OAuth 驗收

1. 確認 Google Cloud 專案已啟用 Sheets API。若同意畫面為外部測試，把能編輯兩份測試表的 Google 帳號加進測試使用者。將下載的 Desktop app JSON 放進專案的 `credentials/google-oauth-client.json`。
2. 在專案根目錄的 PowerShell 設定 `$env:SHEETS_OAUTH_CLIENT_PATH = './credentials/google-oauth-client.json'`。將 `SHEETS_ALLOWED_SPREADSHEET_IDS` 設成兩份核准測試表的 ID，以逗號分隔。ID 是各連結中 `/d/` 與 `/edit` 之間的文字。從同一個 PowerShell 執行本機驗收程序。
3. 首次啟動授權時，由本人在系統瀏覽器登入並核對 Google 的權限範圍，再完成同意。權杖留在當次程序記憶體。重啟、取消或授權失效時，在老師主機重做授權。可在老師畫面點「授權 Google 試算表」，或執行下方唯讀核對命令。
4. **先讀取兩份表。** 依下表逐題核對「題號 → 格位」，兩份都須各讀到 6 個。任一份不符或沒有讀取權限，記錄原因並停止寫回驗收。
5. **再驗證寫回。** 由老師選定可編輯的測試副本，先記錄測試格原值。用測試答案走完搶答與結束流程，執行寫回後讀回。確認只改有成功答案的目標格，再核對並還原測試格。記錄實際指令、12 個目標的比對結果、寫回格位及未執行原因。

唯讀核對命令會在同一次 OAuth 授權後比對兩份表。此工作區的本機設定已填入兩個核准 ID；若另有測試副本，可在命令後明確傳入兩個核准 ID 或連結。預設分頁名稱為「學習單」，不同時可設定 `SHEETS_VERIFY_TAB`。

```powershell
npm.cmd run sheets:verify
```

如果預設瀏覽器沒有開啟，按 Ctrl+C 停止，再執行 npm.cmd run sheets:verify -- --manual。保持終端開啟，在同一台電腦的瀏覽器貼上當次顯示的授權網址。

## 兩份範本的匯入與寫回驗收（F-03、F-04、F-09）

| 範本 | 預期可作答題數 | 逐題格位 |
| --- | --- | --- |
| 單題版 | 6 | 1→G5、2→G7、3→G9、4→G11、5→G13、6→G15 |
| 題組版 | 6（4 個主題號） | 1（1）→H5、1（2）→H6、2（1）→H8、2（2）→H9、3→G11、4→G13 |

以授權的線上測試表核對[答案格基線](../../tests/fixtures/guided-notes/expected-mapping.json)。讓同一組各答一次 1（1）與 1（2），再重送 1（1），確認子題分別受理且重送被拒絕。保留至少一題無作答，寫回後讀回所有目標格，確認子題標記、非目標格與未作答格原值保留。以平移版面、重複子題標記及缺少答案格的測試副本驗證動態定位與錯誤回報。

## 實作完成後的圖表一致性驗證

逐一以組件圖對照入口與服務責任，以類別圖核對資料關聯和唯一性，再依時序圖重演正常收件、拒絕、同步結束、投影與寫回。記錄對應程式位置、測試指令與結果。若發現設計與程式不符，修正差異並重新驗證，圖檔有更新時同步輸出 PNG。

## 投影驗收（F-13）

開始前只示範不含密碼或活動代碼的老師畫面。按開始前切離老師操作頁；
作答中請第 1 組先送答，確認老師私下可見，但投影幕沒有答案、送出時間或組別進度。
等老師結束並確認結果已統整後，再投影每題成功組與答案。同機多分頁可先演練，
實際展示配置須再確認。此流程不需另建投影頁。

## 2026-11-17 實作驗收紀錄

本機 Windows、Node.js 24.22.1、loopback、暫存 SQLite。自動測試以合成資料及 Google 替身執行。

| 指令或檢查 | 結果 |
| --- | --- |
| `npm.cmd run typecheck`、`npm.cmd run build` | 前後端嚴格型別檢查與網頁建置通過。以正式啟動入口確認老師首頁、學生頁與前端 JS 均回 200。 |
| `npm.cmd test` | 通過 23 項。 |
| `npm.cmd run test:integration` | 通過 19 項，包含在完整測試中。 |
| `npm.cmd run test:load -- --profile=classroom` | 40 端三輪通過，每輪 10 筆受理、30 筆重送拒絕。送出窗 5／3／2 ms，p95 45／24／26 ms。 |
| `npm.cmd run test:load -- --profile=overload` | 80 端兩輪、每輪 60 秒，實際約 160 筆／秒、p95 8 ms。每輪 80 筆受理、3576 筆 409、418 筆 413、5526 筆 429，無連線逾時。停止尖峰後 14 ms 可再收件，尖峰中老師可結束且結束後拒收。 |
| `npm.cmd run sheets:verify -- --manual` | 使用者完成 Google OAuth，題組版與單題版各 6 個答案格核對通過。此指令只讀取試算表。 |

組件圖對應雙入口、SQLite worker 與 Sheets 模組；類別圖對應 schema 及唯讀結果；時序圖已加入本機 OAuth，並以正常／邊界測試對照收件與結束。實體手機與投影演練已由本人以兩支手機完整走完流程並完成驗收（記錄日期 2026-11-29，依本人回報；詳細日期與裝置未另行留存）。

### T033 單題版線上寫回驗收

執行 `npm.cmd run sheets:verify-writeback`，由使用者在本機瀏覽器授權。程式重新讀取兩份試算表，兩份各 6 個格位符合基線。新建隔離測試活動，經正式路由登入、匯入、加入、開始、提交第 1 題、結束，並寫回單題版。讀回確認只有學習單 G5 改變。測試值已清除，讀回確認該分頁所有儲存格的值與合併範圍均回到原始快照。指令結束碼 0。

本次 `npm.cmd run typecheck` 通過；`npm.cmd test` 26 項通過。

同機示範入口已用 `npm.cmd run dev` 啟動。老師用 http://127.0.0.1:4173/，學生用 http://127.0.0.1:4174/student。已驗證兩頁均回 HTTP 200。若預覽仍佔用預設連接埠，在設定自用老師帳密的 PowerShell 視窗另外設定 `$env:TEACHER_PORT = "4183"` 和 `$env:STUDENT_PORT = "4184"`，再啟動自己的服務。完成人工展示仍需實際操作學生分頁或手機，以及走一次投影流程。
