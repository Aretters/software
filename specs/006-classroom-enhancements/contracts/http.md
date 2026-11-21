# 006 HTTP／UI Contracts

基準憲章1.2.0。這是計畫契約，新增路由尚未實作。老師入口 `/teacher/*`、學生入口 `/student/*` 沿用本機雙入口／005 HTTPS 同源。所有回應 no-store；非callback變更要求同源、JSON及正確角色cookie，callback另驗OIDC發起意圖。任何 Google token／密碼／完整題目答案不得進URL或錯誤log。

## 通則與版本

- 變更操作除登入／加入／授權發起外，須 UUID `requestId` 與對應 `expectedRevision`。授權／結構驗證後查receipt：同ID同意圖回原成功、不同內容409 REQUEST_CONFLICT；再驗phase／期限／當前版本。已撤銷身分不得靠舊receipt重放成功。
- digest固定帶operation、activityId、actor作用域、目標ID與canonical payload；題組依membership ordinal排序，不能因陣列順序不同誤衝突。帶秘密的意圖只保存環境key的HMAC，無密碼／token原文。
- `activityRevision` 設定／生命週期、`questionRevision` 題目內容、`judgmentRevision` 該答案判定、`scoreRevision` 該答案兩類分數、`resultRevision` 一次有效判定變更命令（包含首次close/end/expire套原判）、`submissionRevision` 該題答案集合、`publicVersion` 可發布內容、`desiredRevision` 展示期望，各自用途不可混用。
- 200重播／一般讀取、201新建、400格式、401缺會話、403明確禁止、404非owner資源、409階段／版本／重複／資源占用、413過大、429節流、503有界容量。錯誤格式 `{code,message,requestId}`，繁中可採取行動，不含內部堆疊或他組答案；429／503附Retry-After。
- 普通body4KiB，單題編輯／政策配對／批次判分32KiB，題組64KiB。字數採code points；未知欄位拒絕，不把字串數字自動轉成下注。

## 老師：建立與政策

| 介面 | 輸入／回應及限制 |
|---|---|
| POST /teacher/activities | 保留舊 name/requestId/profile/durationSeconds；可新增 `rulesVersion: classroom-v1` 明確啟用006，須profile=extended。沒有此欄仍是原004建立語義。回應006含rulesVersion；不能把它存到bonus_profile。 |
| PUT /teacher/activities/:id/rules | prepare only：openingMode sequential/all、priorityPolicy lowest-current/previous-final/none、previousActivityId與groupMappings、publicScoresEnabled、liveSheetEnabled、requestId/expectedRevision。開始後凍結，不默認對舊活動轉政策。 |
| GET /teacher/activities/:id/previous-score-sources | 列本人results且無pending的活動及其resultRevision，分頁20、最多50；不列別人活動或自動配對。 |
| POST /teacher/activities/:id/start | 保留現有路由；006驗全部題設定、參考前場版本與配對、目的地展示保留、可用授權，單交易開始。sequential等老師開單位；all全部單位同時open。外部網路預檢在交易外，交易重驗本地授權世代與資源狀態，不能在FIFO等Google。 |
| PUT /teacher/activities/:id/timer | 沿用整數1–3600或null、expectedRevision／requestId／FIFO。006規則仍整場，不因all模式變成每題計時。 |

開始前若明確勾展示但沒有綁定任何可寫表題／授權／目的地被占，拒絕並給設定提示，不能偷偷把展示關掉。開始後授權失效只標未同步，不阻斷本地收件。

## 老師：題目、進度與判分

| 介面 | 契約 |
|---|---|
| GET /teacher/activities/:id/questions | 題目與ordinal，預設20筆、最多50筆、opaque cursor；只有owner可取正解／參考答案。 |
| POST /teacher/activities/:id/questions | prepare only，題號沿用數字／全形子題、unitId、ordinal、content、kind、options／correctOptionId、referenceAnswer可空；原格mapping只由已驗證匯入提供，手動題mapping=null。 |
| PUT /teacher/activities/:id/questions/:questionNo | prepare only，完整題定義及expectedRevision；開始後不能改content／kind／options／key。單題32KiB與500題／20子題限制雙重驗證。 |
| PUT /teacher/activities/:id/questions/:questionNo/reference | 關題後可修改參考答案≤2000、expectedRevision；不改判分、不自動覆蓋Sheet。學生結果階段才看得到。 |
| GET /teacher/activities/:id/progress?questionNo=... | 未傳時sequential目前單位、all預設第一open單位；可選題／小題。回 selectedQuestion、目前已加入groupCount、submittedGroupCount、依receiptSeq排序答案及各版本。題組完成為完整成功receipt，不把部分草稿算已完成。 |
| POST /teacher/activities/:id/units/open or close | 保留UUID／unit expectedRevision；006sequential依序且最多一open；all開始已全開，不能重開，允許選單位close。首次關閉才將單選原判轉有效判定、結算並發布；close/end/expire共用一次交易，重播不重算。 |
| PUT /teacher/activities/:id/judgments | 沿用groupId/questionNo/status/expectedRevision/requestId；006關題後才可人工判 correct/incorrect/pending，同交易重算全題速度分；相同狀態不加版本。 |
| POST /teacher/activities/:id/grading-batches | 同一questionNo、status correct/incorrect、targets[{groupId,expectedJudgmentRevision}]（1–200且不重複）、requestId。closed only，全部版本一致才全改；一次resultRevision，所有受影響組速度分同交易更新。回batchId／targetCount／resultRevision。 |
| GET /teacher/activities/:id/grading-batches | owner查歷史／可復原狀態，頁20上限50，重新整理仍可操作；不公開他老師帳號資料。 |
| POST /teacher/activities/:id/grading-batches/:batchId/undo | requestId＋expectedBatchRevision；owner、全部目標revision仍等該批afterRevision才全還原。狀態回原值、版本繼續增加；不可redo或對同批二次復原。 |
| POST /teacher/activities/:id/end | 006all同交易關全部open units／children並保存固定結果；手動／expire競爭只一次。未完成單位不補答案。 |

老師UI顯示「最快送出」及「正式答對結果」，不刪原始稽核；當題切換只篩選，不開關學生題目。單選原判／人工覆核分開呈現。

## 學生：密碼、題目、作答與重連

| 介面 | 契約 |
|---|---|
| POST /student/activities/join | 舊活動保留activityCode/groupName；006須groupPassword，首次另有`confirmCreate:true`。未知組且未確認時409 GROUP_CREATE_CONFIRM_REQUIRED，已有組一律驗既有密碼，不因confirmCreate而覆蓋。phase prepare/answer可加入、results拒絕；原會話重連讀view不走新加入。 |
| POST /teacher/activities/:id/groups/:groupId/password-reset | teacher owner、newPassword6–64、requestId／expectedCredentialRevision；AuthLimits後CAS重驗，更新並撤銷所有舊group sessions，不刪已驗證歷史關聯。 |
| GET /student/activities/:id/view | 僅本組；006回rulesVersion、題目內容／選項、openUnits／own submissions、deadline、eligibility、本組已發布分數。從不含key、未關題autoStatus、跨組提交數／submissionRevision、私有結果版本。 |
| POST /student/activities/:id/batches | unitId、requestId、完整answers，short:{questionNo,answerText,wager}；choice:{questionNo,optionId,wager}。不接受學生status／分數／receipt time。all模式可選任一open單位；同單位只成功一次。回accepted／receipt標識／本組已保存內容，不回單選正誤。 |
| GET /student/activities/:id/questions | 同活動驗證，最多50題，含題文／合法選項，不含答案鍵或未公開參考。all可瀏覽全部，sequential依開放規則。 |

加入密碼運算使用獨立GroupAuthLimits的有界2執行＋8等待；每IP＋活動＋組名猜錯最多10／分鐘，且有全域有界來源記錄。429／503清楚提示重試，不佔老師保留FIFO槽。UI不自動無限重送密碼，不保存密碼到草稿。

草稿UI契約：schemaVersion、activity/group/unit／definitionRevision與本地登入世代作key；失敗保留當前form，恢復先查服務端。同組另一端已提交則顯示已提交並清草稿；只恢復答案／押注，不自動提交。登出／換組清原身分草稿，儲存不可用顯示提示但仍能在當前頁作答。

## 公用成績、報告、匯出

- `GET /student/activities/:id/leaderboard`：須本活動group session，且publicScoresEnabled；否則409 PUBLIC_SCORES_DISABLED。回publicVersion、provisional、rows[{groupName,wagerScore,speedScore,totalScore,rank}]，沒有答案、押注、進度或Google資料。teacher同名端點驗owner。
- teacher管理view可取private版本／分數；student與公用總分排除未關單位。相同public內容不能因隱藏auto判分改ETag／公開版本。
- 既有ranking／report／report.csv／replay／results.csv仍沿規則分派；006加wagerScore／speedScore／total／pendingSpeedReason，不改舊CSV欄位或舊活動正解語義。學生報告只本組、參考答案results公開、回放不產生提交。
- GET history／question清單採opaque cursor，預設20、最大50，不把actor ID當可任意指定查誰的參數。

## Google 歷史登入與綁定

獨立於 `/teacher/google/authorize` 和 `/oauth/google/callback` 的 Sheets flow。

| 介面 | 契約 |
|---|---|
| POST /teacher/identity/google/start | purpose=teacher-link/login、allowlisted returnTo。首次link須有效teacher session；login只恢復已連結teacher歷史，不自動建立／合併管理帳號。回authorizationUrl，設短效callback browser cookie。 |
| POST /student/identity/google/start | purpose=login/group-bind；bind須有效本組session與credentialRevision。scope只openid profile，不要求Sheets；Google個人登入本身不給group作答資格。 |
| GET /oauth/identity/callback | 固定已註冊redirect，驗browserNonce cookie／一次性state／PKCE交換、ID token簽章iss/aud/exp/nonce，按purpose矩陣重驗瀏覽器世代及適用的原會話／密碼版本；login無組會話不拒絕，link/bind缺原會話必拒絕。成功只設本系統history cookie及303安全角色路徑，不回token；失敗消耗state、清短效cookie、顯示通用可重試訊息。 |
| GET /student/history | 有效history session，僅active identity_membership之活動本組。作答中只公開已發布單位／自己的提交，不讓歷史接口繞過隱藏單選分數。 |
| GET /student/history/:activityId | 須相應已驗證關聯；可用membershipId指定本人關聯，同場多關聯必須明確選一個；錯誤／他人membership回404，不接受任意groupId。結果可查本組答案／判定／兩分數，舊資料缺欄位標未提供。 |
| POST /student/activities/:id/history-binding | 同時history＋group session；requestId、expectedCredentialRevision，交易驗兩個身分與版本。沒有原組會話者不能僅憑歷史活動碼認領。 |
| DELETE /student/history/:activityId/memberships/:membershipId | 精確指定本帳號且相應activity的membership，requestId；立即撤銷本關聯不刪老師資料，不解除其他Google帳號的關聯。 |
| GET /teacher/history and /teacher/history/:id | history身分連結teacher owner才允許；Google同名／同email不當owner證明。 |
| POST /teacher/identity/logout or /student/identity/logout | 撤銷角色的history／當前group或teacher會話、清cookie與草稿，持久歷史綁定不刪。 |

history cookie HttpOnly、SameSite=Strict、Path=/teacher或/student、8h；雲端Secure。本機 callback 只限同機localhost；手機歷史登入使用可達HTTPS，不用老師電腦loopback代登。callback cookie單獨SameSite=Lax＋10min、只限callback path；角色cookie設定不放寬。

## Sheet 展示、正式寫回與查核

| 介面／事件 | 契約 |
|---|---|
| prepare rules liveSheetEnabled=true | 查有效mapping／owner授權及目的地保留，另一活動占用409 DESTINATION_IN_USE。啟用在開始前固定；無表手動題標「不支援外部展示」但可作答。 |
| 有效提交／關題／改判／undo | writer只更新display_selection與outbox。未關題依原有效序第一份，不用auto原判跳過；關題後最早未錯者，pending清楚標待確認。無候選typed baseline。 |
| GET /teacher/activities/:id/display-status | owner查desiredRevision／lastVerifiedRevision／syncState／operationId；不暴露憑證。期望已變但舊I/O成功不可顯示最新已同步。 |
| POST /teacher/activities/:id/display/pause | requestId／expectedRevision；暫停排程並等待已發操作查證，不等於撤銷可能已送達Google的寫入。未知時保留屏障。 |
| POST /teacher/activities/:id/display/release | owner明確釋放；須已pause或results且無pending／unknown／blocker，不自動清他人內容或改baseline。 |
| POST /teacher/activities/:id/export | 保留舊formal results-only。006須展示已pause／排空、expectedResultRevision及requestId，固定正式已判對結果，使用同destination claim。pending展示不能被當正式正解。 |
| GET export-status / POST export-recovery | 沿用owner、operationId／fence、唯讀復原；display亦可查。沒有舊變更終止證據即使readback吻合仍unknown，沒有force-unlock／盲重試端點。 |

外部worker同一分頁可批次目標格，但讀回逐格比對；答案／暫定文字使用RAW，公式或錯誤型別目標格拒絕綁定；每位老師按預算節流、合併至少500ms，429／5xx以有界退避並明示未同步。所有可能已發出的不明變更先unknown，不能只因可重試HTTP就重新發變更。006 display pending／unknown可繼續本地判分／batch／undo，只更新desired；formal pending／unknown改判回409。舊活動原規則不改，其他活動與有效收件不被外部I/O堵住。

## UI 驗收重點

- 規則確認頁同時說明0–3押注、4／2／1、最低分、模式、展示會公開所選答案；開關不隱藏重要後果。
- 題目編輯、加入、判分、批次復原、草稿與同步皆有loading／空資料／明確失敗狀態；錯誤不只用顏色，手機有可點選label與鍵盤操作。
- 公用成績不沿用包含原始答案的teacher DTO，管理／公開頁明確分開。
- Sheet 與Google歷史授權狀態分開顯示；不能顯示「Google已登入」就推論有表格寫入權。

## 分析修正契約（U1／U2／U3／I1／U4）

- **多格展示**：display-status按questionNo回desiredRevision／lastVerifiedRevision／syncState，目的地另回desiredGeneration／processedGeneration。operation回displayGeneration及固定items[{questionNo,expectedDesiredRevision}]；不得把單一selectionRevision當全部題版本。逐格CAS確認、G7/G8交錯及重啟恢復依data-model §10 U1；unknown無終止證據仍不得再寫。formal固定resultRevision，不混用世代。
- **OIDC目的矩陣**：data-model §10 U2是start與callback共同必要條件。login無teacher/group session可進入，student成功但無membership回空歷史／作答仍需組密碼；teacher未連結sub拒絕，不新建管理權。teacher-link必須原teacher有效；group-bind必須原group與credentialRevision有效，已有history時sub一致。所有purpose都驗browser世代／nonce／state等，登出或切換撤銷pending意圖；callback成功前再驗，不依賴Strict cookie跨站送達。
- **單選發布交易**：提交回應只回收件證據，不帶原判／預估分數；老師可看標示「原判預覽、未計分」。初始judgmentRevision=0；首次關題套原判→1，先全套後重算；一個close/end/expire命令僅一個resultRevision變更，完整題組不拆提交。後續覆核與重播見data-model §10 U3。
- **清單一致**：所有history、teacher/student questions及previous-sources清單均預設20、最大50；limit必須整數1–50，0/51/字串小數或無效／異角色cursor回400，不能默默截斷或跳頁。cursor opaque且綁owner/角色/活動/查詢，排序穩定，不允許跨角色重用。
- **展示效能**：SC-007只適用quickstart §8所定受控正常情境，含至少500ms合併等待，以desired交易commit至同版本全部目標讀回且CAS確認計時。新世代不重設舊樣本時鐘，合併覆蓋樣本另外列出；排隊／配額／unknown／失聯測試另報，不作正常5秒通過樣本。
