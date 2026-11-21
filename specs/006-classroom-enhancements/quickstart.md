# 006 驗收與示範指南

狀態：2026-11-21 實作進行中，僅Setup與部分Foundation完成。以下新路由／mode旗標是後續任務要提供的驗收契約，不是目前可用或已通過的宣告。既有004／005真人驗收不代勾。

## 1. 先決條件

- Node.js 24、現有專案相依套件；使用隔離 SQLite，勿指向正式班級資料。
- 憲章1.2.0、006 spec與三圖；先記錄兩組對006新共同啟用／交付範圍確認。1B／2B／3A不等於全部新範圍已共同驗收。
- 測試資料：一老師、另一老師、五組、同組雙端、兩位不同Google帳號；一單題＋兩小題混合題組、可控假表。
- 真實表只用老師同意的測試副本，保留原始格值／型別／版面及非目標內容；老師本人完成授權，不把憑證貼入紀錄。

## 2. 環境與授權矩陣

| 環境 | 密碼加入／作答 | Google 歷史登入 | Sheets |
|---|---|---|---|
| 同電腦 localhost | 老師4173、學生4174，分瀏覽器cookie環境模擬不同組 | Web client，註冊對應固定localhost callback | 保留既有Desktop OAuth |
| 教室LAN純HTTP | 指定學生端實際IP，同網路手機可加入／作答 | 不以手機127.0.0.1回呼測；改用下列HTTPS環境 | 由server所在電腦完成Desktop Sheets授權 |
| 可達HTTPS／005模式 | /teacher、/student同源 | Web client，固定HTTPS `/oauth/identity/callback` | 原Web Sheets OAuth `/oauth/google/callback` |

本機及雲端共用業務規則，但Google回呼須符合瀏覽器所在裝置與已註冊URI。手機完整Google歷史驗收使用HTTPS，不由老師替學生登入、不把學生導回老師電腦loopback。

後續實作需提供的設定（本輪不修改.env.example）：

| 設定 | 用途 |
|---|---|
| DATABASE_PATH | 隔離DB；雲端仍用持久目錄與exclusive |
| STUDENT_HOST／既有ports或PUBLIC_ORIGIN | 延用005模式，不能混搭任意回呼host |
| GOOGLE_IDENTITY_CLIENT_ID／GOOGLE_IDENTITY_CLIENT_SECRET | 新Google歷史OIDC Web client，僅後端環境；與既有Sheets client用途分開 |
| GOOGLE_IDENTITY_LOCAL_TEACHER_REDIRECT_URI／GOOGLE_IDENTITY_LOCAL_STUDENT_REDIRECT_URI | 同機固定回呼，預期127.0.0.1:4173／4174的 `/oauth/identity/callback`；需加入Google允許清單 |
| OPERATION_INTENT_KEY | 至少32隨機bytes的秘密，帶密碼意圖的HMAC；重啟保持一致，不放程式／log |
| 既有Sheets client／allowlist | 沿用本地憑證路徑與雲端環境設定，學生歷史登入不取得此token |

HTTPS身份回呼從PUBLIC_ORIGIN固定推導，不接受任意前端redirectUri。OIDC只用openid profile；歷史資料是本系統關聯，不需學生Sheets scope。取消綁定不刪老師活動原資料。

## 3. 指令（實作後執行）

在專案根目錄執行，Node版本需為24：

```powershell
node --version
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
npm.cmd run test:load -- --profile=classroom --mode=legacy
npm.cmd run test:load -- --profile=overload --mode=legacy
npm.cmd run test:load -- --profile=classroom --mode=scoring-priority
npm.cmd run test:load -- --profile=overload --mode=scoring-priority
npm.cmd run test:load -- --profile=classroom --mode=extended
npm.cmd run test:load -- --profile=overload --mode=extended
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --opening=sequential
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --opening=sequential
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --opening=all
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --opening=all
npm.cmd run dev
```

classroom-v1／opening參數尚未實作，必須新增明確驗證，不能忽略未知旗標而實際跑legacy。既有174個測試只是上一輪歷史基線，006要記錄實際新數量與失敗；沒有執行不能寫通過。不能用桌面原生套件ABI錯誤當006功能結果。

## 4. 逐項正常與邊界

| 流程 | 正常操作與預期 | 邊界／拒絕 |
|---|---|---|
| 新舊活動 | 建006時明確啟用，舊活動保留原押注及三次未成功 | 遷移／重啟不補006政策、密碼、速度分或身份關聯 |
| 圖片計分 | A～E下注3/0/2/1/3，只有A錯，合計−3/4/4/2/3 | 早pending阻擋未定速度獎勵；0押注可拿4；改判移轉／undo／重試不重複 |
| 最低分優先 | −2/0/5最低組先3秒；並列全有 | 晚加入／改判不改已開快照，跨unit重開不延長 |
| 全題模式 | 選本人已結算前場、手動配對，全部題共同開放／期限 | 無來源選none或改逐題；已開後不可換模式；到期關全部open而非只選中題 |
| 題目／單選 | 手動簡答、匯入補題文、2–8選項唯一正解 | 0/1/9選項、重複、題文超限、開始後改key拒絕；無表題不能寫任意座標 |
| 隱藏原判 | 開題中學生看題文／本組已提交，關題後才看正誤與分數 | 比較view／public／history／公開版本，不能由auto分數或display跳過答案推知正解 |
| 依題進度 | 老師選題看到該題目前組數／完成數及快慢名單 | 切題不改開放；學生不取得當題完成數／逐組進度 |
| 批次與復原 | 版本一致一次全改；重整後可undo；速度分同步更新 | 他老師、某目標後改或ABA全部拒絕；同batch不二次undo |
| 首建組密碼 | 首位確認建組，其他同組正確密碼加入 | 同名並發只一組、錯密碼不覆蓋／不建成員、reset撤銷舊group session且guard隨FK cascade刪除 |
| 晚加入 | 作答中正確密碼加入，看目前可答題 | 無當題優先、截止／關題拒答；results不新加入但原會話可恢復 |
| 代碼複製 | 一鍵複製6位碼 | 複製拒絕可手動選，無密碼；活躍重碼加入歧義拒絕 |
| 草稿／重連 | 填一半重整恢復，送出後失聯先對帳 | 同組另一端先成功則清草稿；換組／帳號／unit不洩漏；損毀／配額提示且保留當前form |
| 公用榜單 | 本活動學生看已發布雙分數／總分，同分1/1/3 | 非成員拒絕；未關單位不提前給自動分數；無Google資料／答案／押注／進度 |
| Google歷史 | 各自Google登入並用有效組會話bind，同帳號跨場查本組 | 錯iss/aud/exp/nonce、state重播／取消／滿槽、同名不同sub、callback途中登出／reset、未綁組拒絕 |
| 解除綁定 | 立即無法查該組歷史，老師原紀錄保留 | 指定精確membershipId、不撤銷同帳號另一組或其他Google帳號、不把Sheet編輯權當history權 |
| 暫定展示 | 首份先標待確認；A錯→B pending先展示→B錯再C對 | 未關題不得按隱藏單選原判跳過A；全錯還原typed baseline，只動目標格；公式目標拒絕綁定、等號開頭答案RAW不執行 |
| 展示協調 | 目的地取得保留，後到無關答案不重複寫；正式匯出先pause／排空 | 兩場同分頁只有一場可用，舊export_attempt／verified_export未決者都阻擋；第三方改動停止、未知無終止證據保持屏障、舊回應不能標新desired已同步 |

正常展示5秒SLO以一位老師、一場活動、一個分頁、quota充足及可控正常外部延遲為驗收情境；多活動排隊或quota受限必須明示等待／未同步，不宣稱所有等待情況都能5秒完成。此限制不放寬本地收件2秒與退載5秒基線。

## 5. 負載與外部失敗混合

40端三輪驗p95≤2秒、正常／同組重送／合法接受數；80端每秒160次、recovery與end各60秒，驗已接受資料無遺失、連續序、兩類分數總和及5秒恢復。新政策各跑sequential／all，並保留舊三種mode。

混入題目選項、非法完整題組、同名首建、猜錯密碼節流、最低分三秒、批次／undo、公開榜輪詢、CSV／歸類、Google身份模擬／歷史隔離與慢Sheet。Sheet慢／失聯不能佔FIFO；unknown不自動重發，滿outbox清楚blocked且之後合併排最新。最差延遲／拒絕碼與p95分開記錄，不用429／503冒充服務崩潰，也不能忽略status0連線失敗。

## 6. 真實 Google／手機／投影

1. 先通過假表、目的地衝突、unknown延遲案例；記錄測試表原typed baseline與非目標內容，不把憑證或學生個資寫報告。
2. 老師本人授權Sheets；兩位學生各自用自己的Google登入HTTPS歷史頁，不借老師帳號。
3. 一老師＋至少兩組獨立手機，確認題目／密碼／晚加入／草稿／同組重送／最低分／整場期限；另開投影公用成績，不使用老師原始答案管理畫面當榜單。
4. 啟用測試表展示，提交→待確認→判錯遞補pending→判對→pause→正式寫回→讀回；全錯時還原原格與型別，核對非目標格未變。
5. 模擬斷線／授權到期後恢復；不明寫入只讀查核且無終止證據時不解鎖。完成後停止展示並明確釋放目的地。
6. 重新啟動服務，驗持久身分關聯、總分、批次、期限及unknown屏障；雲端資料使用持久目錄，回復舊程式只能配回遷移前備份。

每項留下版本、Node／環境、資料、指令／操作、預期、實際、見證／未執行原因。規劃階段本文件無任何已通過人工項目；後續於驗收紀錄逐項填寫。

## 7. FR／SC 驗證追蹤

| 需求 | 自動驗證組 | 人工／指標 |
|---|---|---|
| FR-001–003 | score-components／pending／batch差額／舊score回歸 | SC-001／004 |
| FR-004–005 | priority-snapshot／all到期／FIFO／配對 | SC-002／008 |
| FR-006–008／017 | 題目／nullable mapping遷移／選項／隱藏原判／完整題組 | SC-003／009 |
| FR-009–010 | progress排序／批次／undo版本／ABA | SC-004／006 |
| FR-011–012 | group首建／猜錯／reset／晚加入／活動碼唯一 | SC-002／006 |
| FR-013 | draft／reconnect／對帳與跨身分隔離 | SC-005 |
| FR-014 | public投影／publicVersion／他組隱私 | SC-006 |
| FR-015–016 | fake Sheet／outbox／目的地競爭／typed復原／unknown | SC-007／009 |
| FR-018 | OIDC／identity-membership／歷史／unlink | SC-006／009 |
| FR-019–021 | migration checksum／舊四版資料／雙部署／混合負載 | SC-008／009 |

本表是測試意圖，不建立完整測試套件；具體路徑與任務見 tasks.md，實際執行結果見 acceptance.md。

## 8. 分析修正驗收口徑（U1／U2／U3／I1／U4）

逐項正常／邊界與未執行結果見[acceptance.md](acceptance.md)。逐格固定版本、purpose條件與自動計分狀態，以[data-model §10](data-model.md#10-分析修正版本回呼與計分狀態u1u2u3)及[契約](contracts/http.md)為準。

5秒展示基線：一老師、一活動、一分頁，起始無其他執行／等待操作，使用有效授權、無429/5xx且配額足夠；可控假表將每次讀／寫／核對請求延遲固定100ms。至少100個穩定desired世代逐一完成後再產生下一個，涵蓋1格與至少2格合併；以單調時鐘量測desired交易commit→同G所有目標讀回＋逐題CAS成功，包含至少500ms debounce，至少95%≤5000ms。100ms是測試fixture條件，不是Google延遲保證。

被新desired覆蓋的樣本另列coalesced數量及等待時間，不算穩定樣本通過；另跑持續變動／至少2活動／32waiting邊界／429／unknown，量測等待、拒絕與退載恢復，不從超時中挑成功樣本。真人Google單獨記操作與實際讀回時間，不以假表5秒通過冒充真人驗收。原本40端p95≤2秒、80端160次/秒與退載5秒門檻不變。
