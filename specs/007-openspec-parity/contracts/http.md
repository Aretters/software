# HTTP Contract: 007 新增與變更

**Constitution**: 2.0.0 | **Updated**: 2026-11-26

本次US8建立政策已於提交 aa25a1a（2026-11-26）實作，以下為其契約。非建立命令沿各自既有requestId／expectedRevision信封；建立不要求expectedRevision。錯誤格式`{code,message,requestId}`、Cache-Control private/no-store，Host／Origin／JSON／角色cookie及容量限制保留。


## US8：活動建立與重送（取代006勾選分派）

### POST /teacher/activities

- 普通body上限4096 bytes，只接受name、requestId、profile、durationSeconds、rulesVersion、rulesEdition；不接受body指定actor、scope、courseId或允許舊版旗標。
- name trim後1～80 code points且無控制字元，requestId UUID；durationSeconds缺省或null表示不計時，否則為1～3600整數。數字字串、null edition、未知欄位／版次／規則字串均400。
- 新首次建立省略rulesVersion／rulesEdition → classroom-v1／2；可明示同值。profile省略或extended皆表示新版內部家族，不是選舊extended活動。
- 合法型別的rulesEdition:1或profile:base等舊政策要求，僅在已存在相同原成功操作時可依原契約重播；不存在時400 NEW_ACTIVITY_RULES_REQUIRED。不得在查原操作前一律阻擋這些歷史重播。
- 首次新建201，含activityId、activityCode、name、phase、mode=scoring-priority、profile=extended、rulesVersion=classroom-v1、rulesEdition=2。同意圖重播200、原activityId與原保存版次；舊回應原缺edition欄位時不硬補2，後續view讀原政策。
- 不再依rulesVersion是否存在轉入舊createActivity。新舊活動的view／start／submit／result等仍按原保存政策分派；此修訂不改它們的既有格式。

### POST /teacher/courses/:courseId/activities

- 沿008只接受`{name,requestId}`；現行teacher role cookie與teacher history session／教師資格、course owner全部須有效，TA不得建立。scope從已驗路由courseId推導。
- 委派同一writer政策、首次建立固定2；課程沿008保留HTTP200（首次及重播），回應含真實courseId與新建規則資訊。是否首次建立由writer結果判定，不用HTTP200推定。
- 同一teacher/requestId與原普通活動或另一course操作重用，409 REQUEST_CONFLICT；不把原普通活動補掛、不轉掛、不回假courseId。新課程關聯與原成功操作在同交易保存，重播只能讀。

### 驗證與重播順序

Host／Origin、JSON／4KiB及結構與目前登入檢查完成後，進既有有界FIFO；writer重驗active teacher／適用grant與course owner，再查teacherId＋requestId。原操作存在時依receipt.kind選原解析器及course_id／scope核對；成功即回原結果。只有確定沒有原成功操作後才套新建預設與禁止新建舊版政策。

- 舊classroom-create：保留原省略edition=1的摘要算法及原回應；明示2仍按原2算法，不能拿新預設代替。
- 舊create-intent：原name＋JSON profile/durationSeconds，使用該舊契約的extended/null缺省；不比較目前可變timer或目前名稱。
- 更早名稱限定列：僅允許可證明的原最小name/requestId要求；無法驗證額外欄位時409 CREATE_INTENT_UNVERIFIABLE。
- 新activity-create-v2：canonical意圖含actor、可信scope、名稱、duration及固定版次2；省略與明示新版同值等價。
- 身分撤銷後不能靠原receipt取回活動；所有異意圖／跨scope都保持原資料不變。同一操作並發同內容至多建立1場；不同內容最多1方成功，另一方409。

### 建立錯誤與副作用

| 情境 | 狀態／code | 結果 |
|---|---|---|
| 無效名稱／UUID／未知欄位 | 400 INVALID_ACTIVITY | 不建立 |
| 未知規則／版次、字串版次或null | 400 INVALID_RULES | 不建立 |
| 無原成功操作，明示1／base | 400 NEW_ACTIVITY_RULES_REQUIRED | 訊息「新活動只支援第2版規則」，不建立 |
| 無效duration | 400 INVALID_TIMER | 不建立 |
| 原意圖或course scope不符 | 409 REQUEST_CONFLICT | 原資料不變 |
| 原紀錄不足以核對 | 409 CREATE_INTENT_UNVERIFIABLE | 提示從既有清單開啟原活動，不自動換UUID重建 |
| 登入／history session失效 | 401 LOGIN_REQUIRED或沿008 HISTORY_LOGIN_REQUIRED | 無活動資料／無建立 |
| 無教師資格 | 403 TEACHER_GRANT_REQUIRED | TA亦不可建立 |
| 無權課程 | 沿008的404 NOT_FOUND | 不洩漏他人課程 |
| 超4096 bytes | 413 HTTP_413 | 原狀 |
| FIFO滿或無可用活躍碼 | 503 BUSY／CODE_UNAVAILABLE，Retry-After | 原子失敗，無孤立活動 |

建立／重播成功與失敗均不呼叫Google read/write/clear，不改目的地reservation/blocker。此零外部I/O不取消後續匯入／同步所需授權。

### UI與Demo

- Prepare移除name=classroom checkbox及分支，顯示「新活動使用新教室規則第2版」與功能摘要；不讓使用者選legacy、base或edition1。Courses及Demo同一預設。
- 新操作固定新版payload並保留UUID重試；busy不重複送出、錯誤保留名稱，不無限重試。
- buzzer-create-<teacherId>既有pending以原payload及原欄位省略狀態重試；不得在取出時補2。若新建舊版被拒，先顯示原因，使用者明確建立新第2版操作才用新UUID。不同teacher的pending不得混用；storage損毀／拒絕有提示，不存秘密。
- 重播原舊版活動時直接開原活動，不出現升版選項；後續view與控制依其原政策。課程同意圖重送不能把普通活動拉入課程。

## 老師（原US1～7契約保留）

| 方法與路徑 | 內容 | 說明 |
|---|---|---|
| PUT `/teacher/activities/:id/rules` | 新增 `priorityEnabled`、`syncAfterClose`、`previousAutoMatch` | 準備中；`previousAutoMatch=true` 時可不送 `groupMappings` |
| POST／PUT `/teacher/activities/:id/questions[/:questionNo]` | `kind` 可為 `multiple-choice`，`correctOptionIds: string[]` | 單選仍用 `correctOptionId` |
| PUT `/teacher/activities/:id/units/:unitId/wager` | `{wagerEnabled: boolean}` | 準備中；開始後 409 WRONG_PHASE |
| PUT `/teacher/activities/:id/questions/:questionNo/sheet-reference` | `{useReference: boolean}` | 該題已關閉；需非空參考答案才能啟用 |
| DELETE `/teacher/activities/:id` | `{requestId, confirmName}` | `confirmName` 必須等於活動名稱；寫回待查核時 409 EXPORT_IN_PROGRESS |
| GET `/teacher/activities/:id/top-five` | — | `{publicVersion, provisional, rows:[{rank,groupName,totalScore}]}` |

## 學生

| 方法與路徑 | 內容 | 說明 |
|---|---|---|
| POST `/student/activities/:id/batches` | 第 2 版：同單位各答案 `wager` 相同；多選用 `optionIds: string[]` | 不一致 400 INVALID_BATCH |
| GET `/student/activities/:id/top-five` | — | 同老師 |
| GET `/student/activities/:id/chat` | `?after=<messageId>` 可選 | `{open, messages:[{messageId,groupName,body,createdAt}]}` |
| POST `/student/activities/:id/chat` | `{requestId, body}` | 作答階段；1–200 字；同 requestId 重送回傳同一訊息；非作答階段 409 CHAT_CLOSED |

## 活動檢視（GET `/…/activities/:id/view` 的第 2 版新增欄位）

- `rulesEdition: 1|2`、`priorityEnabled`、`syncAfterClose`
- `units[].wagerEnabled`、`units[].deadlineAt`
- 學生：已關閉單位的 `referenceAnswers`（第 2 版）
- 題目清單：`kind: 'short'|'single-choice'|'multiple-choice'`；老師另含 `correctOptionIds`、`sheetUseReference`

## U1／I1與題組優先契約補充

- 舊course POST仍僅{name,requestId}；驗目前owner及原course_id後，按舊wrapper注入classroom-v1／2重建classroom-create意圖，不得以standalone省略=1核舊course。舊摘要與回應不改。
- 重播成功保證限原活動＋成功紀錄仍在。永久刪除後相同UUID的直接POST視為新建立要求：缺省／2成功時回新ID與2（普通201／課程200），明示舊版400 NEW_ACTIVITY_RULES_REQUIRED；不回已刪資料、不宣稱重播。沒有永久墓碑或新migration。UI已知刪除或取得NOT_FOUND停止原操作自動重送，提示重新建立；使用者明確新建才換UUID。
- 第2版POST batches整單位完整，沿現有answers各列wager傳同一值；UI僅一個下注欄。缺子題／不同wager整份400 INVALID_BATCH、零部分提交。多題錯也只扣一筆；正式得主至多一組，pending不宣稱已確認得主。
- priorityEnabled只接受boolean且準備中可改，開始後409 WRONG_PHASE。僅新建立政策來源的第2版逐題開題由伺服器取本場已公布總分資料集與public_version凍結並列最低資格，與公用榜單顯示開關無關；不得由學生傳總分或資格。未公布判分不影響優先。非優先組前三秒拒絕、不收件；滿3000ms可送但仍受截止限制。關閉立即全組可答；首題全0全部有資格。
- 全題模式仍為既有前場配對一次三秒；不修改舊版參數／回應與版次分派。新2測試需分別驗逐題published與全題previous，不能混用分數來源。

## U3：建立來源及舊第2版開題契約

- creationPolicyOrigin不是可傳入HTTP的欄位，不新增選項；建立body白名單維持，客戶端傳此欄位400 INVALID_ACTIVITY。
- writer由create_operation與精確建立receipt推導historical／fixed-v2-published。舊第2版prepare開始、answer開下一單位，均沿原全部score_component_state及result_revision；新來源第2版逐題才用publishedScores／public_version。老師／課程／Demo共用判斷，歷史建立重播不轉新來源。
- 已保存的優先快照原樣恢復；新標記關聯或回應快照損毀時，開題409 POLICY_ORIGIN_INVALID，訊息「無法確認活動建立規則，請先查核」，零開題／名單副作用、不退回猜測算法。新來源建立交易必須寫完整關聯；不能靠後續命令改receipt切換優先政策。
- full/all前場配對、保底關閉、舊1、既有權限與Google保護不變；本修訂不新增對外回應欄位或修改舊HTTP格式。
