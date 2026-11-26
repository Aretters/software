# 009 HTTP 與畫面契約

## GET /student/courses/:courseId

沿用學生 Google history cookie、現有課程權限與 private, no-store。路徑 ID 使用既有綁定查詢；無效／不存在／無權課程維持404。不新增 body 或 query 參數；客戶端傳 groupId、membershipId、分數或角色皆不得影響可信組籍的解析（現有多餘 query 可忽略，但絕不能使用為授權依據）。不得以教學 session 代替學生身分。

成功200保持 course、role、myGroup、activities、leaderboard，僅新增 mySummary，欄位完整定義見 [資料模型](../data-model.md)。

```json
{
  "mySummary": {
    "membershipId": "current-membership",
    "groupId": "current-group",
    "publishedTotalScore": 3,
    "provisional": false,
    "activities": [
      {"activityId":"a","participated":true,"publication":"published","wagerScore":1,"speedScore":4,"totalScore":5,"provisional":false},
      {"activityId":"b","participated":true,"publication":"published","wagerScore":-2,"speedScore":0,"totalScore":-2,"provisional":false},
      {"activityId":"c","participated":false,"publication":"not-participated","wagerScore":null,"speedScore":null,"totalScore":null,"provisional":false}
    ]
  }
}
```

此例僅節錄新增欄位，其他既有欄位仍保留。教師／助教 course-detail 不新增此欄位。合法學生既有排行榜可顯示原公開欄位；教學帳號的 leaderboard 仍為 null。若教學帳號在另一課程具有合法學生組籍，可依原 courseRole 判定讀自己的摘要，不能藉此取得他組或繞過排行榜限制；本課 owner／ta 使用學生路徑仍維持404。

## 失敗

| HTTP | code | 提示與畫面處置 |
|---|---|---|
| 401 | ACCOUNT_LOGIN_REQUIRED | 請先用 Google 帳號登入；清除目前摘要 |
| 404 | NOT_FOUND | 找不到課程或沒有權限；清除目前課程摘要並返回課程入口 |
| 500 | OPERATION_FAILED | 操作未完成，請稍後重試；成績區顯示重試，不偽造0 |
| 網路中斷 | 無 HTTP 回應 | 無法更新成績，請重試；不呈現舊值為最新 |

錯誤沿用 code、message、requestId，不包含組密碼、憑證、答案或判定。若既有全域限流回覆429／503，顯示可重試訊息並依既有 Retry-After 行為處理，不新增無限制自動重試。

## 畫面

既有活動入口旁顯示是否參加、—／待公布／已公布得分；0與負數原樣顯示，暫定明示，活動進行中不能稱最終得分。小組卡顯示課程已公布總分與更新成績。載入、空清單、失敗均有文字狀態；動態狀態可使用 role=status，錯誤 role=alert。請求必須防止切課、登出、退出小組後的舊回應回填。這是唯讀介面，不建立答案、分數、參加紀錄或 Google 寫入。

## 範圍識別

[009-ROW4] 暫定新增範圍，待共同確認；只處理圖片第4項。保護關聯為[F-02]、[F-12]、[F-13]，不改既有規則。
