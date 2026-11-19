# Data Model

## Teacher

- id UUID 主鍵；display_name 去前後空白後 1–40 Unicode code points，拒絕控制字元。
- local 的 username_normalized 為 ASCII 英數底線 3–32 字轉小寫，唯一；username_display 保存合法顯示值。environment 老師保留原有環境帳號名稱，正規化仍轉小寫。
- credential_source 為 local 或 environment；local 必有加鹽 password_hash，environment 不複製環境密碼雜湊到資料庫。
- state 本期為 active；created_at 為伺服器時間。
- local 密碼 8–128 Unicode code points，不 trim；確認密碼完全相同且不儲存。HTTP 解碼及長度檢查先於 KDF。

## Session

新增 teacher_id 外鍵。老師會話必須對應 active Teacher，學生會話沿用 activity_id/group_id。token 仍只存雜湊、有效 8 小時；登入成功輪替，登出及逾期失效。升級刪除無 teacher_id 的舊老師會話。

## Activity

新增 name，trim 後 1–80 Unicode code points，拒絕控制字元；owner_teacher_id 外鍵。新活動 owner 必填且不接受客戶端指定。舊活動可暫時無 owner，老師操作拒絕，僅原環境帳號合法登入可交易領回。既有 id、六位 code、階段、revision、格位及答案保留。

phase 仍為 prepare → answer → results；建立在 prepare，有效匯入後才開始。若 002 已安裝，遵循其逐題狀態，不新增另一套計分規則。

## CreateOperation

複合主鍵 teacher_id/request_id，request_id 為 UUID；保存正規化 name、activity_id、created_at。活動與操作同交易寫入。重試相同 name 回原結果，不同 name 回 409；不同老師的相同 requestId 互不影響。不得先回成功再寫防重紀錄。

## SchemaMigration

id 主鍵、checksum、applied_at。每個 migration 同交易套用並記錄，失敗回滾；啟動時驗證已套用 checksum，不相同則停止並提示恢復正確版本。測試空庫、舊庫、重啟、失敗回滾及獨立功能升級。

## 不變條件

- owner 欄位不由網頁輸入，也無本期轉移 API。
- 老師查詢活動使用 id 與 owner 一起篩選；不屬於本人回 404，不透露名稱、組別或答案。
- 非 owner 在外部呼叫前被拒；匯入完成後提交時仍核對 owner、phase、revision。
- Google token 僅於伺服器記憶體按 teacherId 分隔，不存 Activity、Session 或瀏覽器。
- 遷移測試核對所有原答案、code、格位與學生會話不變。
