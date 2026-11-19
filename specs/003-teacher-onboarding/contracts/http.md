# HTTP 與畫面契約

沿用老師本機入口、JSON 4 KiB 上限、Host/Origin 檢查及 HttpOnly、SameSite=Strict 的老師 cookie。學生入口不註冊下列老師路由。錯誤統一為可操作的 message，禁止回傳或記錄密碼、雜湊、Google token、完整 OAuth URL；會話 token 僅允許透過安全 Set-Cookie 傳送，不得出現在 JSON 或日誌。

| 方法及路徑 | 輸入 | 成功 | 失敗 |
| --- | --- | --- | --- |
| POST /teacher/register | displayName, username, password, confirmPassword | 201，teacher id/displayName/username，提示登入；不發會話 | 400 欄位提示、409 帳號不可使用、429 稍後重試 |
| POST /teacher/login | username, password | 200，安全 teacher 摘要及新 cookie | 401 帳號或密碼不正確、429 稍後重試 |
| POST /teacher/logout | 無 | 204，刪除伺服器會話並清 cookie | 沒有有效會話亦 204 |
| GET /teacher/session | 無 | 200，安全 teacher 摘要 | 401 請重新登入 |
| GET /teacher/activities | 無 | 200，本人活動 id/name/code/phase/revision 清單 | 401 請重新登入 |
| POST /teacher/activities | name, requestId | 新建 201；重播 200，同一 id/name/code/phase | 400 名稱或 UUID 錯誤、401 未登入、409 同鍵不同內容 |

帳號忽略大小寫，保留原環境老師帳號名稱不可註冊。註冊重複不透露帳號的姓名或其他資料。拒絕未知輸入欄位，所有 id/query/表單都由伺服器驗證。

所有現有活動路由仍保留原方法與 payload，逐一增加 teacherId/owner guard，包含活動 view、開始、結束、Sheets 匯入、匯出及重試。未登入 401、其他老師活動 404、本人活動階段衝突沿用 409。Google 未授權提示完成 Google 授權，不能把它當老師登入失敗。任何 OAuth 初始化及 callback 均綁發起的 teacherId 和一次性 state/PKCE，不能由另一老師會話接收。loopback callback 以發起時的 teacherId/tokenHash 綁定授權操作，交換與保存 token 前查核該會話仍有效；登出或同瀏覽器換帳號取消原操作，不要求 callback 攜帶 /teacher cookie。

## 畫面

首頁老師入口有登入和建立帳號切換。註冊明示全部格式，成功回登入並帶入帳號，清空密碼。登入顯示姓名、自己的活動及名稱輸入框。建立時停用重複送出，網路失敗以相同 requestId 重試；改名視為新操作。成功顯示名稱、六位代碼、準備中和匯入講義。

登入狀態由 session API 恢復，不將密碼或 token 寫入 localStorage。切換帳號清除活動與答案快取；登出清畫面。錯誤保留合法非機敏輸入，註冊錯誤清密碼後請重新輸入。活動名以 React 文字顯示，不使用 HTML 插入。活動 URL 識別不構成存取權限。

## 相容與回應欄位

POST /teacher/session 為 POST /teacher/login 相容別名，不提供旁路驗證。新註冊帳號採 ASCII 格式，原環境帳號登入保留既有名稱。

活動回應欄位採既有 activityId、activityCode，另含 name、phase；活動列表封裝為 activities 陣列。身分回應封裝為 teacher，僅 id/displayName/username。網頁可在 sessionStorage 依 teacherId 保存不含憑證的待建立 name/requestId，以供網路失敗或重新整理後重試。
