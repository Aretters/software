# Data Model

| Entity | Fields and validation |
| --- | --- |
| Activity | 新增 mode，僅 legacy 或 scoring-priority。既有列預設 legacy，新建列明確指定 scoring-priority。phase 仍只準備→作答→結果。 |
| Submission | 新增 wager，可為 NULL（只限 legacy），新模式必須是整數 0、1、2、3。答案與下注同一交易鎖定，同活動／組別／完整題號唯一。 |
| QuestionRound | activityId、questionNo、ordinal、status（pending／open／closed）、openedAt、priorityUntil、closedAt、revision（非負整數，初始 0，pending→open 與 open→closed 各加 1，同狀態重試不增加）。主鍵 activityId＋questionNo，ordinal 在活動唯一，活動最多一個 open 回合。完整題號沿用匯入值。 |
| PriorityState | activityId＋groupId 主鍵、missStreak 非負整數，開始時 0，開題消耗時歸零。獨立表避免修改現有開始後凍結的 group 觸發器。 |
| RoundEligibility | activityId＋questionNo＋groupId 唯一，記錄開題時是否優先。開題後固定；學生只讀自己的資格。 |
| Judgment | activityId＋groupId＋questionNo 唯一且外鍵至提交，status 為 pending／correct／incorrect，revision 非負整數。只有 closed 回合可判定。 |
| ScoreEntry | 判定識別＋revision 唯一，delta 為整數，createdAt、老師操作識別。追加後唯讀；每筆變更以新 contribution 減舊 contribution 計算。 |
| GroupScore | 按活動和組別加總 ScoreEntry.delta 的衍生視圖，空集合為 0，負數合法。 |

| OperationReceipt | activityId＋requestId 唯一，操作種類、要求摘要與原始回應。相同 ID 不同要求拒絕。記錄與活動變更同交易，用於判定及開關題重播。 |

## Migration boundary

首次升級版本 002 前一次定稿本文件全部新表、欄位與約束。版本紀錄與全部 DDL 同交易提交。後續業務故事只填服務邏輯，若 schema 再變動，另增 003 以上版本，不能修改已執行版本期待自動重跑。

## Transactions and transitions

- 開始新模式活動時，建立按原表列序排列的回合及各組 PriorityState；只開始活動，不自動開題。
- 開關題的 expectedRevision 指向該 QuestionRound.revision；它獨立於活動可見版本及 Judgment.revision。先依 requestId 回原結果，再對新操作比較目前回合版本。不同意圖的舊版本要求回衝突。
- pending→open 僅老師依 ordinal 開放下一個未開回合。交易保存優先組快照，若有優先組 priorityUntil=openedAt+3000，否則 priorityUntil=openedAt。只消耗當輪優先組。
- open→closed 與本題勝者確認、各組 streak 更新在同一交易。重試不得再更新 streak。無提交時全部組加一。
- 送答只接受該活動目前 open 題、活動作答中及有效資格。到達時間須大於等於 openedAt；到達時間小於 priorityUntil 時要求本組有優先資格。
- 待判定 contribution=0，correct=+wager，incorrect=-wager。3 分 correct→incorrect 追加 -6，incorrect→correct 追加 +6。
- 判分交易先檢查 requestId 的既有回應，再使用 expectedRevision。若最新狀態已等於要求值則回目前結果，不追加。否則必須 revision 相符後更新並追加一次 delta，0 分改判仍記錄版本和 0 delta。
- 結束活動同一交易關題及結算 streak，再設為結果。已結束可對 closed 回合判分及改判，不受理新答案。
- 舊資料不產生虛構下注或結算。legacy 模式沿用全題收件和現有結果；畫面顯示歷史活動，不提供新增下注或優先操作。

