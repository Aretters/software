# Research

| Decision | Rationale | Alternatives considered |
| --- | --- | --- |
| TS、React/Vite、Fastify 單程序 | 共用型別與驗證；Fastify 可設定解析大小、逾時；學生、老師各自監聽並各自限制容量。 | 多服務與多副本增加部署與跨程序排序負擔。 |
| 預先配置本地老師帳號；老師入口只綁 loopback | 符合已授權帳號，不依賴 Google 登入；伺服器驗證 scrypt 密碼雜湊，限制登入速率，以 HttpOnly、SameSite=Strict 會話及精確 Origin 檢查保護寫入。主機之外不得經學生入口呼叫老師路由。 | Google OIDC 可做，但展示無須聯邦登入；不以學生選擇角色當授權。 |
| 活動代碼加自填組名 | 沿用使用者選定的分組流程，同活動同名合併，且會話固定所加入的組。知道共享代碼者可在準備階段輸入其他組的名稱。 | 老師預建各組及獨立發碼須增加課前分組操作。 |
| 500ms 有抖動的同源版本查詢 | 協議簡單、不需長連線；版本未變回 304，禁止跨角色快取；瀏覽器只在前一請求結束後查下一次，暫時錯誤退避到 2 秒，恢復後讀最新版。SC-002 仍須實測。 | SSE/WebSocket 可減少輪詢，但需要管理長連線、慢端與重接。 |
| 單一 SQLite writer、專屬 worker、短交易 | HTTP 事件迴圈不被同步資料庫 I/O 卡住；有界排程而非資料庫鎖定順序決定收件，交易確認後才成功。SQLite 放本機磁碟並選經修補版本。 | 記憶體不耐重啟；PostgreSQL 多一個服務，留給多機需求。 |
| Sheets 電腦版 OAuth，與老師登入分離 | 沿用已下載的用戶端 JSON，由使用者在系統瀏覽器授權。本機 loopback、S256 PKCE、state 和短時效控制驗證回呼。此次完整驗收授予 Sheets 讀寫 scope，業務層以兩個核准表 ID 限制操作。 | 服務帳戶須另外建立及分享試算表。網頁 OAuth 需要不同的用戶端和回呼部署。 |
| Vitest＋專案內 Node 負載驅動器 | 同一套存取契約可驗證 40 端同步突發、80 個不同身分的固定送出速率、拒絕及提交完整性。使用獨立服務、測試資料庫與 Sheets 替身。 | k6 可用但額外安裝；手動點分頁無法穩定重現尖峰。 |

| 使用同一 `questionNo` 字串表示單題及子題 | 匯入、送答、排序與寫回使用同一識別，單題用「1」，子題用「1（1）」，兩種版面各有 6 個可作答項目。 | 只用子題號會跨題組碰撞；用列號當識別會把格位當成題目身分。 |
| 依標題、儲存格值與合併區判讀兩份範本 | Sheets 回應提供合併範圍及網格起始位移，可用於辨識題組跨度及合併答案格左上位置。 | 寫死 B/G/H 欄會在移動版面時失效，只讀儲存格值則無法可靠辨識合併跨度。 |

新增參考：[Sheets 網格資料與合併範圍](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/sheets)、[Sheets 批次寫入](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchUpdate)。

參考：[Fastify Server](https://fastify.dev/docs/latest/Reference/Server/)、[SQLite WAL](https://sqlite.org/wal.html)、[SQLite Isolation](https://www.sqlite.org/isolation.html)、[Google 電腦版 OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)、[Sheets RAW](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption)、[Sheets 配額](https://developers.google.com/workspace/sheets/api/limits)。
