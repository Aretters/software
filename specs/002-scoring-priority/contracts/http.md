# HTTP and UI Contract

沿用既有老師／學生入口、會話、Origin／Host 驗證、4 KiB body、錯誤格式及容量限制。

| Interface | Input | Output and rules |
| --- | --- | --- |
| GET /teacher/session | 老師 Cookie，可選 activityId | 沿用 003 的 teacher 安全摘要，另回 authenticated；若指定活動則驗證存在並回選定活動識別與 mode。活動 ID 不存在 404。不得建立新活動。 |
| GET /student/session | 學生 Cookie | 回會話綁定 activityId、groupId、groupName 與 mode，不能由輸入改選組別。 |
| POST /teacher/activities | 原建立輸入 | 輸入沿用 003 的 name/requestId，回傳 mode，伺服器建立 scoring-priority 模式。 |
| POST /teacher/activities/:id/start | 空物件 | 新模式建立回合與優先紀錄，進作答階段，等待老師開題。 |
| POST /teacher/activities/:id/rounds/open | questionNo、requestId、expectedRevision | 僅能開原表順序的下一題，上一題必須 closed；同一題重送回既有狀態，不重開倒數。 |
| POST /teacher/activities/:id/rounds/close | questionNo、requestId、expectedRevision | 僅關目前題，重送回同一已關狀態，不重算優先紀錄。 |
| POST /student/activities/:id/submissions | questionNo、answerText、wager | 新模式 wager 必填 number 整數 0 至 3；學生組別來自會話。未開／已關、優先期無資格均 409；非法下注 400。未受理不保留順位。 |
| PUT /teacher/activities/:id/judgments | groupId、questionNo、status（correct／incorrect）、expectedRevision、requestId（唯一操作識別） | 僅老師判 closed 回合的已受理提交。先以 requestId 去重，相同操作重播回原結果；重用相同 requestId 卻改內容回 409。新操作版本衝突 409，相同狀態重試無變更。回 revision、該組 totalScore 與本次 delta。 |
| POST /teacher/activities/:id/end | 空物件 | 結束並原子關閉目前回合，不重算已關回合。 |
| GET /teacher/activities/:id/view | 原會話 | 原資料加 mode、當前回合、每組總分、下注、判定版本與每題開關狀態。 |
| GET /student/activities/:id/view | 原會話 | 原資料加 mode、本組 totalScore、本組下注及判定紀錄、目前完整題號、回合階段、priorityUntil 與本組 eligible。 |

## Refresh recovery

角色頁初始化先呼叫同角色 session 端點。沒有有效 Cookie 回 401，清除舊畫面並顯示登入／加入，不自動重建組別。學生以會話活動恢復最新回合、分數與倒數。老師建立或選定活動時將 activityId 放入老師頁的查詢參數，重新整理後交給 session 端點驗證，再讀活動快照。URL 的 ID 不是授權憑據，不能取代 Cookie。

僅把活動識別放入 URL，不放答案、密碼或權杖。網路暫斷沿用輪詢退避，整頁重整走上述恢復流程，兩者均需獨立測試。

## Synchronization and privacy

- 500ms 輪詢沿用現有退避。serverNow 透過 X-Server-Time 回應標頭提供，含 304 回應，保持 ETag 對應資料而非時鐘。
- 學生 ETag 只依本組資料及公共回合狀態產生，他組提交、判分、分數或 streak 不得改本組快照。其他組優先名單不下傳。
- 畫面倒數用伺服器時間估算，伺服器在收到要求時重新驗證時段。沒有優先組直接可答。等待下一題、優先期未開放、已關題、忙碌均須顯示原因。
- 學生本組總分顯示在等待、作答與結果。老師畫面能逐題開關、對各組已收答案判正誤和改判；改判提示預期差額，並顯示可追溯紀錄。
- 對既有 legacy 活動，送答原有兩欄仍合法；新模式缺 wager 則拒絕。老師不得對 legacy 啟動新模式操作，提示建立新活動。
- 所有新增老師操作走同一 FIFO 的老師保留容量。403 代表角色越權，404 代表活動／提交不存在，409 代表階段、優先資格或版本衝突；429／503 提供 Retry-After。

## Google Sheets

沿用核心 OAuth、核准表 ID、原格驗證、RAW 寫回及讀回規則。只寫原先最早收件成功組答案，下注及改判只影響分數；無作答題及非目標格保留。此功能的自動化和壓測使用 Sheets 替身。


開關題的 expectedRevision 是 QuestionRound.revision（初始 0，開題後 1，關題後 2）；要求帶唯一 requestId，回合變更使用版本條件；相同操作重試不得重開舊題或消耗兩次資格。所有角色檢視使用單一讀取交易形成一致快照。

## 明確回應形狀

沿用 activityId/activityCode/name/phase 與 003 的 teacher 封裝，不另建登入路由。view 的 rounds 為原表序陣列，欄位 questionNo/ordinal/status/revision/openedAt/priorityUntil/closedAt；currentRound 為 open 回合，若沒有則為最後 closed 回合。學生回合僅含自己的 eligible；老師可含 eligibleGroups。學生分數欄位為 totalScore、scoreEntries、submissions；老師在 groups 各筆取得 totalScore/missStreak/submissions。提交附 wager/status/revision/delta，scoreEntries 只含本組 questionNo/revision/delta/createdAt。pending contribution 固定 0，畫面不自行預算總分。

老師任一活動路由都必須符合 003 owner guard，非本人的活動回 404。所有 GET view 在同一 SQLite 讀取交易中完成。回合與判分的原始成功回應與 requestId 同交易保存，未知 body/query 欄位拒絕。
