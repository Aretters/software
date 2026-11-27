# 010 請求與導航生命週期（U2） [010-UI] [F-13] [F-14]

## 兩種generation

- ownerGeneration：帳號／role／課程／活動／目前組籍變更、登出或撤權時遞增。與可信身分及資料歸屬綁定。
- navigationGeneration：同owner的screen／work切換或返回時遞增，只決定目前可見區域、焦點與導航訊息。不可代替ownerGeneration取消資料owner。
- 原generation概念由這兩個欄位取代；Prepare／Join／Courses資料owner維持，請求攜帶ownerGeneration及必要的資源鍵／版本，導覽回呼另攜帶navigationGeneration。

## 在途請求處理表

| 事件／請求 | 同owner只切screen／work | owner變更、退出或撤權 |
|---|---|---|
| 已送出的原必要GET | 不取消、不重新發送；成功可更新同owner資源快取，若仍在該頁且nav相符才改焦點／顯示訊息，不得把舊頁重開 | AbortController取消最佳努力；回應即使到達也因ownerGeneration不符丟棄，不更新新owner快取 |
| 首次panel GET未完成又返回 | 共用同一in-flight Promise／載入狀態，回來仍等待原請求，不啟動第二次；失敗記該panel可重試錯誤，不自動重發 | 丟棄舊in-flight與私有快取；新owner首次讀取仍原授權流程 |
| 原useActivityView及已訪問panel | 不卸載、不重設ETag／requestId；原版本更新可生效，切tab本身不追加GET | 清理舊輪詢、取消舊GET；新角色／活動至多一份新view流程 |
| POST／PUT／DELETE尚在處理 | UI顯示原owner層pending，允許切合法顯示區但不重新觸發同意圖；同owner結果可更新對應資源及operation狀態，不自行導航、聚焦或把成功通知貼到不相干頁 | 不假設中止fetch能回滾伺服器；新畫面不得接收舊owner內容或成功訊息，不能以失去回應視為未寫入而重送 |
| 寫入失敗／逾時／結果不明 | 沿原操作的requestId、版本及查核／重試政策；不新產生requestId、不自動重寫；同owner返回可見原pending／待查核狀態 | 只在原合法身分重新驗證後，依原端點查核或對帳；不新建跨帳號私有快取或授權 |
| 401／403／404權限失效 | 即使nav已變，只要仍同owner也必須撤銷其私有資料與合法面板，不把錯誤當普通panel失敗 | 舊owner錯誤不清空另一個已驗證新owner的資料 |

資料快取只在原owner生命週期內，以原role／course／activity／membership／資源及版本為鍵；它不是新全域快取或持久授權。較早資源版本不得覆蓋新版本。URI、log與trace不存操作payload、答案或憑證。

## 草稿與phase

同owner切合法work保留未送出草稿與intents；pending只是禁止重複動作，不必阻止無副作用的tab顯示。跨owner導航遇dirty可提示保留／放棄，但登出／撤權必須立即清私有顯示；不得阻止伺服器截止或phase轉換。phase變化即重算合法面板，凍結舊設定並按原版次對帳，不能為了保草稿延長作答或執行舊權限操作。

## 必測時序

同owner A→B、A的GET晚到：B不被重開，A快取可更新；返回A不再GET。A首次GET未完成連切10次：只有1次初始化。同owner寫入後切B：伺服器執行一次，結果記原操作，不把B強制帶回A。寫入後換帳號／退組／撤權：新owner不顯示舊內容，原寫入不得盲目重送。舊owner的401晚到不得登出新owner。上述均測正常成功、一般失敗及結果不明。
