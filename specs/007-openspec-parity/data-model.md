# Data Model: 007 與 OpenSpec 組功能一致

**Constitution**: 2.2.0 | **Updated**: 2026-11-26（US11：寫回改為開始時自動設定 live_sheet_enabled＝1、sync_after_close＝1，無 schema 變更；US9：遷移 009 將 activity_chat_message.body 上限改為 500 字；US10：遷移 010 將 question_count_bound 觸發器改為每場 100 題；其餘無 schema 變更）

既有007遷移已發布；本次建立預設修訂沿用001～008全部原SQL／checksum，不修改DDL預設、不新增migration、不批次補規則。以下先保留原US1～7欄位，再定義US8建立與重播不變量；本次功能變更已於提交 aa25a1a（2026-11-26）實作。

## 擴充欄位

| 資料表 | 欄位 | 說明 |
|---|---|---|
| activity_rules | rules_edition INTEGER 1／2，預設 1 | 歷史DDL預設1保留；本次所有首次新建由共用服務顯式寫2；公開命令不提供升降版，既有開始後凍結仍保留 |
| activity_rules | priority_enabled INTEGER 0／1，預設 1 | 逐題模式保底開關 |
| activity_rules | sync_after_close INTEGER 0／1，預設 0 | 1＝關題後自動寫回（搭配 live_sheet_enabled=1） |
| activity_rules | previous_auto_match INTEGER 0／1，預設 0 | 全題前場於開始時依組名自動配對 |
| question_unit | wager_enabled INTEGER 0／1，預設 1 | 本單位是否押注；開始後凍結 |
| question_unit | deadline_at INTEGER NULL | 第 2 版逐題倒數的單位截止時刻 |
| question_definition | choice_mode TEXT 'single'／'multiple'，預設 'single' | kind='single-choice' 時區分單選與多選 |
| question_definition | sheet_use_reference INTEGER 0／1，預設 0 | 自動寫回時以老師答案覆寫 |

## 新資料表

- **question_correct_option**(activity_id, question_no, option_id) PK 三欄；FK → question_option。多選正解，準備中可改。
- **submission_option**(activity_id, group_id, question_no, option_id) PK 四欄；FK → submission、question_option。多選學生選項，不可變。
- **activity_chat_message**(activity_id, message_id PK, group_id, request_id, body 1–200 字, created_at)；UNIQUE(activity_id, group_id, request_id)。
- **activity_deletion**(activity_id PK, started_at)：刪除交易期間的標記，交易結束前刪除。

## 規則與不變量

- 第 2 版單位狀態：所有小題 correct → correct；任一 incorrect → incorrect；否則 pending。
- 單位分數只記在單位 ordinal 最小的小題（head），其他小題 wager_score=speed_score=0。
- 單位押注：單位內所有提交的 wager 相同；wager_enabled=0 時必須為 0。
- 多選：提交選項 1–8 個、不重複、皆屬於該題；判定為集合相等。answer_text 為依選項 ordinal 排序、以「、」連接的選項文字。
- 單位倒數：開題時 deadline_at = opened_at + duration_seconds×1000（只在第 2 版逐題模式且 duration_seconds 非 NULL）。
- 不可變紀錄（automatic_judgment、submission_choice、score_component_entry、unit_priority_*、score_entry、round_eligibility）的刪除保護、activity_rules 保留與題目凍結的刪除保護，在 activity_deletion 有該活動時放行。


## US8：建立時保存的活動政策

| 概念／既有儲存 | 欄位與關係 | 本次設計不變量 |
|---|---|---|
| Activity | id、owner_teacher_id、mode、bonus_profile、phase、duration_seconds、course_id | 新建仍使用mode=scoring-priority及profile=extended；extended本身不代表edition2；課程歸屬只在首次建立交易設定 |
| ActivityRules | activity_id PK/FK、rules_version=classroom-v1、rules_edition=1或2 | 新建顯式寫2；無列的既有活動保持舊分派，既有1／2不重寫；classroom-v1是政策識別，不是活動版次1 |
| CreateOperation | teacher_id＋request_id PK、name、activity_id FK、created_at | 所有入口共用唯一操作範圍；不能因換課程另建相同操作；原name作原意圖比對，不取活動目前名稱 |
| OperationReceipt | activity_id＋request_id PK、kind、digest、response | kind決定原契約；舊列不可改摘要／回應以迎合新預設，新列activity-create-v2保存完整可驗意圖摘要與回應快照 |
| CreationScope（應用型別，不增表） | standalone或course(courseId)，與actor共同組成原建立意圖 | 由可信入口與owner檢查產生，非使用者body；新摘要及回應保存scope，舊操作另核對activity.course_id |
| PendingCreateDraft（同瀏覽器） | 以teacherId隔離的name／UUID／原可選欄位 | 無密碼／token；保留原欄位省略語意，不把舊pending強制補成2。成功清除，錯誤保留，改意圖需新UUID |

類別圖的CreationOperation表示create_operation與原receipt的邏輯投影；scope／receiptKind不是新增SQL欄位。新scope保存在receipt摘要與response內，原course_id沿008既有欄位核對。

### 新receipt格式 activity-create-v2

digest為canonicalDigest，固定涵蓋operation=activity-create-v2、actor teacherId、可信scope、trim後name、profile=extended、durationSeconds（缺省null）、rulesVersion=classroom-v1、rulesEdition=2。可選新欄位的缺省與明示等價值正規化一致；requestId作用域由主鍵提供。

response保存原activityId、activityCode、name、phase=prepare、mode、profile、rulesVersion、rulesEdition及creationScope／courseId（普通為null）。HTTP可不公開內部creationScope，但writer重播必須使用其原值。回原成功快照不表示活動目前階段仍prepare；後續view按實際活動查詢。

原子交易：重驗建立資格／course owner → 查原create_operation → 原格式比對／scope核對並回重播，或僅首次新建才套2 → 配置無活躍衝突代碼 → INSERT activity與rules2（課程含course_id）→ INSERT create_operation及receipt → commit。任何失敗全回滾；無pending建立操作表，不留只建活動未建receipt的中間狀態。

### 原格式解析與錯誤

1. `classroom-create`沿原canonical欄位及省略edition=1演算法；只在edition2包含rulesEdition:2。依原回應保存版次，不以現在預設重算。
2. `create-intent`沿原JSON(profile,durationSeconds)及create_operation.name；已確認舊契約省略值為extended／null，base需原意圖相同。不能混入classroom新版欄位。
3. 名稱限定歷史列只能核對最小name／requestId；多帶原資料不能證明的欄位拒絕CREATE_INTENT_UNVERIFIABLE，不假造原profile或timer。
4. 類型／白名單／UUID等結構錯誤先拒絕；「合法型別的舊政策」須等確認沒有原成功操作後才按NEW_ACTIVITY_RULES_REQUIRED拒絕，否則會破壞舊合法重播。
5. 跨scope、不同原意圖或原活動course_id不符回REQUEST_CONFLICT；不改綁課、不另建。原receipt未知kind／缺乏足夠意圖資訊拒絕，不降級成只比名稱。

### 狀態與跨版切換

| 起點／事件 | 結果與寫入 |
|---|---|
| 沒有成功操作，新合法建立 | 建立1場第2版，快照與receipt同交易 |
| 沒有成功操作，明示舊版 | 400且零資料列／零Google寫入；沒有成功receipt |
| 已有成功操作，同原意圖／scope | 回同活動原版次，不新增或修改任何規則／分數 |
| 已有成功操作，內容／scope不同 | 409，不改原資料 |
| 登入／教師資格／course owner撤銷 | 拒絕；不得憑舊receipt繞過現行權限 |
| 建立交易commit前失敗 | 全回滾；下次仍按首次新建政策 |
| commit後回應丟失 | 同requestId核對原receipt，包含跨改版前已成功的1版或legacy |
| 重整／啟動／部署／既有prepare開始 | 依原政策分派，無升版、降版或分數重算 |

### 四政策家族×三階段相容矩陣

舊版（含base）、004 extended、006 edition1、原edition2，各取prepare／answer／results共12情境。版本欄位、題目／答案、原receipt_seq、judgment／ledger、priority snapshot與正式結果逐列比較；只有合法操作本來需要的phase轉換可變，不能因部署或讀取更改政策。原未決寫回與目的地blocker亦不刪改。

沒有rules列的歷史活動不可補列；有edition1或2的原列維持。007的DEFAULT1負責舊列相容，公開建立服務顯式2負責新政策；兩者不可互換。歷史seed在隔離測試層，不新增正式ALLOW_LEGACY_CREATE設定或舊版建立路由。

## 分析修訂不變量

- 歷史course classroom-create意圖：驗course_id後，以舊wrapper的classroom-v1／2補內部欄位再驗原digest；外部course body仍只有name/requestId。standalone舊省略edition仍為1，不共用新default轉換器。
- 永久刪除後CreateOperation／OperationReceipt亦不在，沒有永久UUID墓碑；此時按新建立驗證，可建新2但無法重播或找回原ID。activity_deletion不作歷史查詢索引；UI已知刪除時停止原pending重試，明確新建才換UUID。保持原SQL及schema不變。
- 新建立政策來源的第2版逐題優先快照（見下方U3）：source=current，total取publishedScores同一已公布資料集（未公布單位不計）；score_basis_version存開題當時public_version，lowest_total為所有已加入組的最低已公布總分，unit_priority_group保存所有並列最低group_id。沿用現有欄位，不以result_revision冒充公布版次；版次1的欄位語意與算法保留。
- 關閉保底source=none、無資格列、沒有等待；首題全0全組有資格；[opened_at,opened_at+3000)只准優先組，恰3000ms開放全組但不延長截止。題組快照一次，晚加入／後續改判不改原快照。
- UnitScore與單一得主不變：完整原子提交、所有小題共用wager、全對+w、任錯-w、其餘0，僅head記帳；多個錯誤也只扣一次。單一正式得主與前三速度獎勵分開。

## U3：建立來源與優先快照分派

CreationPolicyOrigin為伺服器推導型別，不新增表或SQL欄位：

| 值 | 證據 | 第2版逐題未開單位 |
|---|---|---|
| historical | 舊kind或沒有新來源標記 | 原score_component_state全部加總；score_basis_version=result_revision |
| fixed-v2-published | create_operation與activity-create-v2 receipt同activity_id/request_id且teacher_id=owner_teacher_id，原response.activityId正確且原固定版次2可驗 | publishedScores資料集；score_basis_version=public_version |
| invalid | 有新kind但關聯或快照不一致／損毀 | POLICY_ORIGIN_INVALID；開題全回滾，不寫單位狀態或資格 |

只檢查精確建立requestId的receipt，不用任意operation receipt猜來源。新來源只可由首次共用建立交易產生且後續不可改；historical成功重播保持原kind。無標記不補標記、不追填規則、不改edition；原SQL／checksum保持。

既有unit_priority_snapshot一律讀原資料，不呼叫freeze重建。舊2在prepare改版後開始或answer再開下一單位仍historical；已計算快照即使分數更動亦不改。source=current保留，score_basis_version的意義依來源區分，不能混用result與public版號。全題previous及none保留原流程；新來源沒有改變全題來源規則。

補充實體核對：unit_priority_snapshot實際欄位為score_basis_version（不是先前文件誤稱的source_revision），沿原欄位保存分來源的版本，不新增欄位。publishedScores公開回應沒有groupId；抽共用內部公布分數查詢保留groupId供資格快照，公開回應仍投影原白名單，不增加內部ID。來源關聯同時驗create_operation.teacher_id=activity.owner_teacher_id，避免其他操作或擁有者紀錄誤判。
