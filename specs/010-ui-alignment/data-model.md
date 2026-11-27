# 010 導覽與工作區資料模型 [010-UI]

## 持久資料

不新增資料表、migration、登入資訊或伺服器規則欄位。課程、活動、權限、答案、比分及Google資料沿用原契約；本文件的模型只描述前端狀態。

## PageAlignmentItem

| 欄位 | 約束 |
|---|---|
| id | UI-01至UI-14，恰14筆且不可重複 |
| referenceCommit | 固定714d05db8469d29b3fc80a9b1e6e149190bf8f7b |
| actor／phase | 與spec故事及原可信角色／活動階段對應 |
| target／preservedDifference | 必填，逐項引用page-differences，不把保留差異當遺漏 |
| evidenceStatus | pending／aligned／preserved／out-of-scope；只有實際證據可由pending轉移 |

## NavigationContext

| 欄位 | 約束 |
|---|---|
| role | teacher／student，由目前路徑與已驗證session決定，不由query授權 |
| authKind | google／legacy-teacher／activity-session／anonymous，沿用現有可證明身分 |
| courseId／activityId | 可缺省；只作目的地，不證明擁有權，格式與可信回應核對 |
| membershipId／groupId | 只取伺服器的目前組籍，不能從URL或同名小組認領 |
| screen | home／account／join／create-team／create-course／course／assistants／password／leaderboard／admin／new-activity |
| work | settings／questions／monitor／results／tools，僅老師活動工作區使用 |
| phase／rulesEdition | 只取活動回應；未知不推定第2版、不開放操作 |
| ownerGeneration | 帳號／role／課程／活動／目前組籍或權限改變才遞增；資料與寫入回應只屬於原owner |
| navigationGeneration | 同owner切screen／work／返回時遞增；只限制焦點、可見通知及導航，不取消原owner請求 |
| returnTarget | 只允許本角色的既有內部目的地；不接受外部URL或當作登入returnTo擴權 |

## WorkspaceState

| 欄位 | 約束 |
|---|---|
| activeWork／visitedPanels | 只能包含目前角色及階段合法項目；首次進入合法panel才初始化 |
| menuOpen／accountOpen | boolean，最多一個浮層開啟；切頁後均false |
| triggerFocus／headingFocus | 同頁焦點參照，不序列化；關閉回觸發器，完成導航聚焦目的頁標題 |
| dirty／pendingOperation | boolean；有待處理寫入時禁止重複動作；離開dirty活動要提示或保留 |
| requestIntents | 原資料擁有者保存，不因切tab產生新requestId |
| loading／error | 沿用原操作狀態，不將失敗映射成成功或0分 |

學生AnswerDraft保持原version=1、activity/group/generation/unit/definitionRevision隔離及原requestId。教師編輯、選項ID及未保存設定只在同授權活動生命週期內保留；不新建跨活動持久快取，不把正解、密碼或憑證寫進URL／log。

## 狀態轉換

1. 舊網址→解析白名單→既有身分與資料驗證→合法預設目的地。
2. 同活動切work：先dirty／pending檢查，再切選取與焦點；保留父層與已訪問合法panel，不重設ETag或intents。
3. phase改變：重新計算合法work，原選取不合法才回新階段預設；不因URL保留準備期操作。設定dirty可顯示已凍結提示，但不能繼續寫入。
4. 換課／換組／失效／登出：遞增ownerGeneration及navigationGeneration、最佳努力取消舊GET、清除私有panel及浮層；已發寫入不視為可回滾；草稿依原隔離與清理規則處理。
5. 導覽本身沒有業務寫入；使用者明確操作才呼叫原流程，payload、防重、版本及重試政策不變。

## 在途請求與驗證證據（U2／U3）

| 實體 | 必要欄位與約束 |
|---|---|
| InFlightRead | ownerGeneration、resourceKey、revision、Promise／AbortController；同owner／資源初始化去重，成功可更新原owner快取但不能導航，較舊版本不覆蓋新版本 |
| PendingMutation | 原owner、原requestId及原payload識別、pending／success／failed／unknown；不序列化私有payload到URL／log，不因切頁建立新意圖，unknown依原查核流程 |
| UITrace | schemaVersion=1、feature=010、fixtureId=ui010-v1、appRevision、8個固定角色階段情境、B／N分類計數、view／ETag檢查及passed；缺一或雜湊不符即拒絕010驗證 |

appRevision及比較規則見 [負載契約](contracts/load-validation.md)；請求的取消、快取及跨owner失效以 [生命週期契約](contracts/request-lifecycle.md)為準。同owner切頁不清原合法快取，身份失效立刻清除；兩者不能再共用單一generation。
