# HTTP Contract

除登入和加入外都驗證伺服器會話；狀態變更僅接受預定同源、JSON，並檢查 Origin；教師和學生 Cookie 分別使用不同名稱與用途。主機名稱、表 ID、題號、組別及內容皆做格式、長度與權限檢查。

| 介面 | 操作者 | 行為 |
| --- | --- | --- |
| POST /teacher/session | 主機老師 | 預先授權帳號登入，不揭露不存在的帳號。 [F-01] |
| POST /teacher/activities | 老師 | 建立準備中活動並回傳 6 位活動代碼。 [F-01] |
| POST /teacher/activities/:id/import | 老師 | 輸入核准表 ID、工作表、預期可作答題數（每一子題各算一題）；完整驗證後更新。 [F-03] [F-04] |
| POST /teacher/activities/:id/start、/end | 老師 | 共用交易排程；拒絕不合法階段。 [F-05] [F-06] [F-15] |
| GET /teacher/activities/:id/view | 老師 | 送出狀態、時間、答案與結果。 [F-07] [F-08] |
| POST /teacher/activities/:id/export | 老師 | 結束後開始寫回；回傳確認結果或需查核狀態。 [F-09] |
| POST /student/activities/join | 學生 | 輸入 activityCode 與 groupName。準備階段依活動及去除前後空白的組名建組或加入，然後簽發固定組別會話。無效輸入或活動已開始時不改資料。 [F-01] [F-02] |
| GET /student/activities/:id/view | 學生 | 階段、題號與本組作答狀態；結束後才包含全班每題成功組及答案。 [F-10] [F-12] [F-13] [F-15] |
| POST /student/activities/:id/submissions | 學生 | 僅 questionNo、answerText，組別來自會話；201 表示交易已提交。 [F-10] [F-11] [F-14] |

老師與學生檢視、送答及逐題結果使用匯入後的 `questionNo` 字串，例如 `"1"` 或 `"1（1）"`。送答只接受該活動中完全相符的完整識別。未知識別回 400，同組同一可作答題的重送回 409。

檢視使用角色專屬 revision/ETag、Cache-Control: private, no-cache；學生的版本不能因他組送答而改變，避免從更新頻率推知他組進度。用活動階段版本＋該組版本；老師使用完整版本。未登入 401，越權 403，非法輸入 400，階段錯誤或本組已作答 409，太大 413，太頻繁 429，容量已滿 503。錯誤包含 code、可讀訊息及 requestId；429/503 提供 Retry-After，不表示已受理，也不保留順位。

NFR-001 初始容量：學生送答 JSON ≤4 KiB、答案 ≤512 個 Unicode 字元；每學生會話突發 2、每秒補 2 次，全活動突發 60、每秒補 60 次；答案排隊上限 64 筆，另保留 4 位給老師開始／結束，共用 FIFO 不插隊。使用短交易、有限請求讀取時間、獨立的讀取／快照限額；老師 loopback 不共享學生 HTTP 容量。正負載不應碰到限額；超載以 429/503 拒絕且不跨過關閉界線。加入與登入按來源限制頻率，避免試探活動代碼。
