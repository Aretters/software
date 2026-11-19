# Research — 老師身分與活動建立

研究依據為現有 auth/session、HTTP routes、SQLite worker、Sheets OAuth 及 003 規格，不新增套件或變更既有框架。

## 身分與密碼

Decision — Teacher 持久化姓名、正規化唯一帳號和加鹽 scrypt 雜湊。使用 crypto.randomBytes 與非同步 scrypt，沿用既有雜湊格式和固定時間比較。實作需設定固定、可驗證的 KDF 參數，不接受用戶提供雜湊或成本。

Rationale — 使用者已選自行註冊，現有單一環境帳號無法表達多老師。密碼不進入 SQL trace、例外、request log 或前端儲存空間。

Alternatives considered — 外部身分平台超出本機專題需求；只保留環境帳號無法完成註冊。

## 歸屬與舊資料

Decision — session 綁 teacherId，活動綁 owner；所有老師操作驗證兩者。舊老師會話全部失效，學生會話保留。舊活動名稱補「未命名活動」，owner 暫空且不可由一般註冊者存取。原環境帳密成功登入後，交易建立 environment-source 老師並領回未歸屬活動。環境帳號的正規化名稱保留，註冊不得使用；未設定可用原帳密時，舊活動維持隔離並提示原管理者恢復設定，不分派給第一位註冊者。

Rationale — 防止新帳號取得既有答案，也保留歷史代碼、格位及資料。

Alternatives considered — 第一位註冊者接收所有活動有越權風險；刪除舊活動會破壞資料。

## 交易與遷移

Decision — 防重鍵為 teacherId 加 requestId，同鍵不同名稱回 409。遷移 registry 逐檔記錄 ID、checksum、時間，交易套用尚未套用的檔案，已套用檔案不可更改。003 遷移只依賴核心 001，不假設未實作的 002 已存在；未來 002 需測試核心及含 003 兩種升級路徑，不以最大版本號跳過較小編號。

Rationale — 目前核心初始化沒有正式升級機制；002 與 003 都會增修 schema，需要防止重放或漏套。

Alternatives considered — 修改已使用的 001 SQL 無法升級既有資料；只存單一最大版本會漏掉稍後加入的獨立功能。

## Google 與負載

Decision — OAuth 記憶體 client 依 teacherId 隔離，外部寫入前驗證 owner。沿用環境試算表 allowlist，Google 授權不等於應用程式老師身分。註冊/登入每來源每分鐘最多 10 次，共用最多 2 個 KDF 計算、最多 8 個等待者，超出回 429 與 Retry-After。無效或不存在帳號採一致登入錯誤；客戶端不得取得 token。

Rationale — 全域 OAuth client 在多老師環境會共用錯誤 Google 權限；限制昂貴密碼運算可避免大量輸入拖垮搶答。

Alternatives considered — 每個 HTTP 要求重新 Google 授權破壞體驗；無上限計算會耗盡資源。

所有規劃未知項目均已採上述決策解決；實測效能在實作驗收時記錄。
