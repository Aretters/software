# Data Model

| 資料 | 欄位與限制 |
| --- | --- |
| TeacherAccount | 預先授權帳號識別與伺服器端密碼雜湊設定；不儲存明碼。 |
| Activity | id、activityCode（6 位，開放加入的活動間唯一）、phase、revision、spreadsheetId、sheetId、importFingerprint、nextReceiptSeq、openedAt、closedAt、endSeq；phase 只可準備→作答→結果。 |
| Group | id、activityId、displayName、normalizedName；正規化後組名在活動唯一，開始後凍結。 |
| Session | token 雜湊、角色、有效期限；學生綁定一個 activityId 與 groupId，多個 session 可同組。 |
| Question | activityId、questionNo、mainNo、subNo（可空）、sheetId、targetRow、targetCol、baselineCell；活動內題目識別與目標格各自唯一。 |
| Submission | activityId、groupId、questionNo、answerText、receivedAt、receiptSeq；同活動組別題號唯一；活動內收件序號唯一。 |
| QuestionResult | 依活動及 questionNo 取得 receiptSeq 最小的提交，無提交則為無作答。 |
| ExportAttempt | activityId、目標計畫摘要、時間、狀態（待確認／成功／已知失敗／結果未知）；不得含外部憑證。 |

- `questionNo` 是統一的字串識別。主題號和可選子題號正規化為無前導零的正整數表示，單題如 `1`，子題如 `1（1）`。提交以活動與 `questionNo` 對應題目，組別在每道可作答題獨立去重。檢視依匯入時的工作表列序顯示。
- 服務收到完整且大小合格的要求後，在任何非同步業務操作之前進入有界 FIFO。時間只供顯示，單序列決定同時收件與階段邊界。不能入列立即拒絕，不保留順位。
- 開始、送答、結束依同一順序交易；先驗證 session、組別、題號、內容和階段，再確認第一次有效提交。收到結束命令前已入列者依序處理；結束命令後的提交不得越過階段邊界。
- 先 commit 再回覆已受理；重送不得改既有答案或排序。勝者為每題最小 receiptSeq 的有效答案，未作答不產生勝者。正式結束後結果唯讀。
- Google OAuth 授權狀態是當次本機程序的暫態資料。回呼 state 和 PKCE verifier 僅在授權期間存在，權杖只在授權程序記憶體中。Activity、Session 及 ExportAttempt 不保存 Google 憑證或權杖。
- 原表只保存必要定位與比對資訊。再讀取不符即停止；Google Sheets 沒有本設計可依賴的讀後條件寫入，交付流程須先停止外部共同編輯，再寫回及讀回驗證。
