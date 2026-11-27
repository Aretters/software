# 010 導覽、畫面與既有介面契約 [010-UI]

## URL相容

保留 `/`、`/teacher`、`/student`、`?courses=1`、`?history=1`、`?activity=...`及`?leaderboard=...`的既有含義。解析優先序維持main現況：合法獨立leaderboard→history→courses→原活動管理／作答，不接受screen把獨立投影或歷史頁改成私有管理頁。

- 課程：`/teacher?courses=1&screen=course&courseId=<id>`，學生同理。
- 帳號：`/<role>?courses=1&screen=account`；未提供screen視為home。
- 課程其他目的區使用data-model的screen白名單，須附courseId者為course、assistants、password、new-activity；leaderboard可先選課，無課程時顯示空狀態。
- 老師活動：`/teacher?activity=<id>&work=settings|questions|monitor|results|tools`。
- source=manual／sheet僅為建立畫面偏好；無值預設manual，不傳作伺服器授權。
- 重複的screen/work/courseId或格式不合法參數：顯示無效目的地訊息並replace到本角色安全預設，不發寫入；未知screen/work同樣安全回退。既有格式有效但無權ID仍依原401／403／404處理，不洩漏對象存在。
- URL只放目的地，不放UID、答案、正解、密碼、憑證或returnTo外部網址。既有OAuth returnTo保持原有限路徑，不為新screen放寬。
- 導覽以集中pushState／replaceState及popstate同步狀態；返回／前進套用同一合法性檢查。保留Prepare原select的activity參數更新，合併而非互相覆蓋。

## 目的地及權限

| 目的地 | 可用條件／資料 |
|---|---|
| home／account | 有效本角色Google帳號；原教師／活動session沒有Google帳號時可進原活動入口，不假造UID或顯示Google私有資料 |
| join／create-team | 有效學生Google帳號，沿用課程碼與組密碼表單 |
| create-course | 原teacher:true資格；admin不自動取得教師資格 |
| course | 原課程owner／ta／有效student角色，符合路徑角色 |
| assistants／password／new-activity | 原course.role=owner；不讓助教進入或送出操作 |
| leaderboard | 原合法課程回應及leaderboard非null；教學帳號學生限制維持，不能用screen繞過 |
| admin | 原teacher/account.admin=true，僅重組既有授予教師表單，不增加使用者列表、刪除或撤權 |

只在前端限制可見性不構成授權；每次原有操作仍由原端點與可信session檢查。帳號頁使用已有home回應，不為頁首增加帳號輪詢。課程排行從同一course-detail取得，不引入另一份私有來源。

## 老師活動工作區矩陣

| 身分／階段 | 預設 | 工作區及操作 |
|---|---|---|
| 擁有者／準備 | settings | settings、questions、monitor（顯示已加入小組）；不提供tools／results，準備期既有授權、預覽與匯入歸questions |
| 擁有者／作答 | monitor | monitor、tools；設定與題目定義不可修改，原可用參考答案及開關題仍在monitor |
| 擁有者／結果 | results | results、monitor、tools；monitor保留原合法改判／批次／復原，tools保留既有結果工具 |
| 助教／準備 | monitor | 僅顯示原等待資訊，不新增準備期監控資料查詢 |
| 助教／作答 | monitor | classroom已關題的原查看／判分／批次；Clusters／CSV／Report／Replay皆不可用，monitor可讀同步狀態但不能管理同步 |
| 助教／結果 | results | 原view結果、已關題批改／批次／本人批次復原及唯讀同步狀態；不開owner-only CSV／Report／Replay／Clusters／寫回／參考答案編輯 |
| 歷史版次 | 依原phase | 配置可對齊，但只呈現原版次已存在的工具與操作，缺乏的功能不補造 |

最終工具範圍已固定於 [工具權限矩陣](tool-permissions.md)，以端點及worker／operation共同授權為準，不只看前置allowAssistant。

## 配置與焦點

桌面>1120px：頁首品牌與工作區導覽、右側帳號選單；內容依標題／階段→工作區tabs→左右題目導覽與主內容→所屬操作列。≤1120px收為目錄，題目導覽置於主內容上方。最低360px不整頁水平溢出；表格使用局部捲動區與可讀名稱。維持原CSS主題變數，配色及字型可不同。

導覽可用一般nav／連結；工作區tabs若採tab語意須完整tablist／tab／tabpanel及方向鍵操作，否則使用一般導航連結與aria-current，不做半套tab互動。決定採後者：可聚焦的導航按鈕，aria-current標目前項目，Tab逐項、Enter／Space啟動，沒有方向鍵tab承諾。浮層按Escape關閉並回觸發器；切目的頁後聚焦標題。隱藏panel須hidden並inert，不能Tab進入或僅以CSS移出畫面。

## 不增加讀取或寫入

- 同activity／role僅一份useActivityView，ETag、既有輪詢頻率不變；不在新導覽再掛一次。
- 首次訪問目的頁可使用該既有功能原必要GET；同工作區切回已訪問panel不因重掛載追加GET。既有revision變更仍按原邏輯更新，不叫新增背景查詢。
- 純screen/work改變：POST／PUT／DELETE為0；在穩定revision切work10次，新增活動view輪詢實例0、已訪問panel初始化GET0。
- Courses的009明確更新保留；使用者按更新才重查，不移植參考組課程計時刷新。
- 原有提交、判分、復原、建立、預覽、匯入、Google寫回端點、body、requestId及成功／失敗語意不變；本輪無新增後端端點。

## 建立與草稿

manual／sheet切換不建立活動；「建立並前往設定」僅沿用原create或course-activity-create一次，失敗重試沿用原requestId。已建立後的下一步只導航。預覽沿用原預覽，匯入仍需原明確操作；來源切換不觸發授權或寫回。

同活動合法面板first-visit後保持掛載；QuestionEditor、ActivityRules及建立意圖不以work作key。學生QuestionAnswer的原activity/group/generation/unit/definitionRevision草稿與requestId維持。跨活動或離開合法phase時先提示dirty狀態，或依原隔離保留；失效身分無論dirty與否必須立刻清除私有顯示，不能由草稿阻止撤權。

## 分析修訂的規範性契約

[工具權限矩陣](tool-permissions.md)是U1唯一權限對照；[請求生命週期](request-lifecycle.md)以ownerGeneration／navigationGeneration取代原單一generation；[聯合負載驗證](load-validation.md)明定U3消費軌跡、來源雜湊及通過條件。上述精化不改既有業務權限或端點。
