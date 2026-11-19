# Data Model: 簡易小投票器

## 固定問題與選項

| Entity | Fields | Rules |
| --- | --- | --- |
| PollQuestion | text、options | text 固定為「今天午餐要吃什麼？」；只有兩個選項 |
| PollOption | id、label | id 為 bento 或 noodles；label 分別為便當、麵 |
| PollState | counts、selection、error、hasVoted | 每個 App 實例獨立建立，不存入持久儲存 |

- counts：bento 與 noodles 各一個非負安全整數，初始為 0。
- selection：bento、noodles 或 null；初始 null，成功投票後保留選項。
- error：null 或 missing-selection、invalid-selection、vote-failed，對應 UI 契約的固定訊息。
- hasVoted：初始 false；第一次成功送出變 true，決定結果區是否顯示。
- 不保存個別投票紀錄、身分、時間或其他個人資料。

## 輸入驗證

邏輯邊界接收 unknown，TypeScript 型別不能取代執行期驗證。
null、undefined、空字串與全空白字串歸為 missing-selection。
只有精確的字串 bento 或 noodles 合法；其他字串、數字、物件、陣列（包括單元素陣列）
及布林值均歸為 invalid-selection，不自動轉型或修正非空字串。
表單以同名 radio 控制選項；計票函式仍自行執行上述驗證。

## 狀態轉移

| Event | Preconditions | Result |
| --- | --- | --- |
| mount / reload | 無 | 新 counts 為 0、selection=null、error=null、hasVoted=false |
| select | 合法選項 | 替換 selection；counts 與 hasVoted 不變 |
| submit missing | 無選項 | 更新 error；counts、selection、hasVoted 不變 |
| submit invalid | 非法輸入 | 更新 error；counts、selection、hasVoted 不變 |
| submit valid | 合法選項且可安全加一 | 只增加該項 1 票；error=null、hasVoted=true，保留 selection |
| submit failed | 計算失敗或安全整數上限 | error=vote-failed，所有票數保持原值 |

先完成驗證與新票數計算，再一次提交狀態；不先修改原 counts。
React functional state update 確保連續送出使用最新票數；計票不放在 render 或 Effect 中。
同一明確送出只套用一次更新；再次點擊視為下一次投票，不加入每人限投機制。
兩個獨立 App 實例不共用可變物件；卸載後重新掛載重新計票。

## 測試映射

- 正常：bento 與 noodles 各投一票、便當→麵→便當得到 2:1。
- 邊界：首次投票保留另一項 0、空輸入、全空白、未知字串、錯誤型態、多選陣列。
- 邊界：到達 Number.MAX_SAFE_INTEGER 時拒絕再加一並維持原票數，顯示 vote-failed。
- 生命週期：重新掛載回復初始狀態，兩個實例投票互不影響。
- 恢復：先失敗再合法投票，只加一票並清除錯誤。
