# 006 Data Model

本文件為設計，不是已套用 migration。所有時間為伺服器 epoch ms；原有 ID／FK／收件序不重寫。新增規則列僅屬新建立且明確啟用006活動，禁止部署時補列至歷史活動。

## 1. ActivityRules／政策分派

`activity_rules`：activity_id PK/FK activity、rules_version 固定 classroom-v1、opening_mode sequential|all、scoring_policy wager-speed-v1、priority_policy lowest-current|previous-final|none、previous_activity_id 可空、public_scores_enabled、live_sheet_enabled、rules_revision、frozen_at、public_version。

- bonus_profile 仍為 extended，activity.mode 仍為 scoring-priority；活動沒有 rules 列時必須用原001–005語義。
- prepare 可改設定，開始時固定政策、前場與組別對照；開始後不許從all改sequential、切政策或臨時啟用即時展示。
- sequential 用 lowest-current；all 用 previous-final 或明確 none；前場必須同擁有者、results、無 pending 且當下已確認版本。
- `previous_group_mapping`：新 activity/group 與 source activity/group 複合 FK、source resultRevision／final total 快照；兩邊各組配對唯一，禁止憑同名自動認領。all 開始後晚加入組無此場資格。

## 2. Question／QuestionDefinition／Options

保留 `question(activity_id,question_no)` 為所有既有提交／membership 的 FK 目標。006 migration 受控重建後：sheet_id／target_row／target_col 三者全 NULL 表無表手動題，或三者全非負且有效表題；baseline_cell 仍為原型別 JSON，支援string／number／boolean／null；展示mapping檢查userEnteredValue，目標若含公式或錯誤型別則拒絕，不降型還原。原題號數字及全形子題格式不變，不引入任意字串題號。

`question_definition`：activity_id＋question_no PK/FK、ordinal 非負且同活動唯一、content 1–2000 code points、kind short|single-choice、reference_answer ≤2000、definition_revision、locked_at。匯入後的006題必須補齊內容才可開始；舊活動不補造 definition。手動題建立以顯式 ordinal 排序，不按 NULL 格位排序。

`question_option`：question FK、option_id 穩定隨機ID、ordinal 0..7、text 1–200、unique(question,ordinal)；同題顯示文字 trim 後不得重複。正解存 `question_key(question FK,correct_option_id)` 並引用同題選項，單選恰有一個、簡答不設。參考答案與正解不是正式勝者答案。

prepare 可編輯，答題開始鎖 content／kind／options／key；參考答案可由老師在關題後修訂版本，但不自動改分。題目集合上限500、每單位1–20。讀給學生的 definition DTO 永不帶 key；reference 只 results 可見。

## 3. Units／Eligibility／late join

沿用 question_unit／unit_membership／question_round。替換 one_open_unit 無條件唯一索引為查詢索引及 INSERT／UPDATE 模式 trigger：沒有006 all政策者最多一個open；006 all 可多open，但不能跨活動／不存在unit。

開始：sequential 保持 pending 等老師開第一單位；all 同交易將全部 units／children 開放，使用同一 openedAt、priorityUntil、deadlineAt。手動 end／expire 在同交易關閉全部open一次，未開題不補造提交。單位狀態 pending→open→closed，不可倒退。

`unit_priority_snapshot`：activity/unit PK、source current|previous|none、score_basis_version、lowest_total 可空、opened_at、priority_until；`unit_priority_group`：snapshot FK＋group FK。插入後不可修改／刪除。sequential 開題取當下已計分總和，所有並列最低；all 取前場凍結快照，全部單位同一三秒。沒有 eligibility row 的晚加入者視為 false，不在開題後補寫快照。

`activity_group` 原主鍵與 trim 精確名稱唯一維持；只有006 phase=answer允許新插入，其他活動仍prepare限定，組名更新／刪除不因此開放。新組起始總分0。teacher progress 的分母是查詢當時目前已加入組數，不是預估全班人數；題組完成代表本組所有子題有一次完整成功 receipt。

新建活動配置六位碼時同交易排除所有 prepare／answer 使用碼；006不得與既有活躍活動重碼，舊重複碼不追溯改動。新建舊政策活動亦需避開006保留碼。加入查到多個可用候選時拒絕，不挑第一筆。

## 4. GroupCredential／session proof

`group_credential`：activity/group PK/FK、scrypt_hash、credential_revision≥1、created_at、updated_at、reset_by_teacher_id 可空。6–64 code points、非全空白、不得控制字元，密碼不 trim／改寫後再驗；組名可 trim。首次建組必須 confirmCreate=true；並發同名唯一勝者，其他人重新驗其正確密碼後才能加入。

`student_session_guard`：token_hash PK/FK session ON DELETE CASCADE、credential_revision、local_generation；每次狀態變更及歷史綁定重驗。密碼 reset 更新revision並刪除該組全部既有 student session；歷史關聯不隨課堂換密碼抹除。驗密碼／hash在AuthLimits槽，writer只收hash與驗證結果、CAS重驗當前revision，不處理scrypt。

密碼重設等帶秘密的冪等意圖使用環境提供的 `OPERATION_INTENT_KEY` 做 HMAC-SHA256，receipt只保存digest，不保存原密碼／可離線猜測的明文摘要。金鑰至少32隨機bytes且部署重啟保持一致，未設定時拒絕啟用006密碼管理並提示設定，不回退硬編碼key。

## 5. Submission／Judgment／ScoreComponentEntry

沿用 immutable submission：question/group FK、receipt_seq、received_at、answer_text、wager。單選的 answer_text 為選項當時鎖定文字，新增 `submission_choice` 關聯穩定 option_id，不相信前端送顯示文字。簡答 trim後1–512；wager嚴格整數0..3。

新增 `automatic_judgment`：submission複合PK/FK、definition_revision、original_status、created_at。隨提交保存原判，但有效 judgment 初始化 pending/revision=0；首次關題才套用原判為有效判定，關題後老師可覆核，原判不覆寫。未關單位的自動原判不進public／student／history，暫定展示也不可用它跳過答案。

`score_component_state`：submission PK/FK、wager_score、speed_score、speed_rank 可空、provisional_reason 可空、score_revision≥0、result_revision。保存本次對帳後絕對值；speed_score∈0/1/2/4，wager_score∈−3..3。

`score_component_entry`：entry_id、activity/group/question FK、component wager|speed、score_revision、delta 整數、operation_id、cause judgment|batch|undo|auto-publish、created_at；unique(activity,group,question,score_revision,component)，append-only。速度分由他組變動時本組只增scoreRevision，不偽增judgment.revision。006只讀本帳本合計，不與舊 score_entry 相加；舊 group_score 不重定義。

pending：按receiptSeq累計更早correct與pending；沒有較早pending者可取得確定前三獎勵；可能受pending影響者先入速度0並標待確認；已有三個更早correct者其速度0確定。改判重算全題各組，差額＋操作receipt＋全部state＋resultRevision一起commit。未變更狀態／成功重播不增版本或ledger。

`published_unit_state`：activity/unit PK、published_revision、published_at；單位關閉才可發布該單位分數。`public_version` 只在可公開內容改變時增加。teacher讀私有resultRevision；student/public/history不回傳會暴露未關題原判的resultRevision、correct key、跨組submissionRevision或完成數。

## 6. GradingBatch／Undo

`grading_batch`：batch_id PK、activity FK、owner_teacher_id、request_id、payload_digest、question_no、status applied|undone、result_revision_before/after、created_at、undone_at；unique(activity,request_id)。一次只處理同小題≤200個submission。

`grading_batch_item`：batch FK＋submission FK唯一、before_status、before_revision、after_status、after_revision。先驗所有版本，再改判、全題重算速度、一次resultRevision及receipt。undo要求owner及每目標 current revision==該批after_revision；即使後來改回同值也拒絕，避免 ABA。undo把狀態還原但judgment revision繼續增加，不倒退版本。一次批次最多undo一次，重試同ID回原結果，不提供redo。

## 7. GoogleIdentity／Membership／history session

`google_identity`：id PK、provider固定google、sub、display_name可空、created_at；unique(provider,sub)。email不當權限鍵，也不要求email scope。

`teacher_identity`：teacher_id FK且唯一、identity_id FK且唯一、linked_at；已有有效老師登入才能link。已被另一teacher連結時拒絕，不自動合併帳號。

`identity_membership`：membership_id UUID PK、identity_id與activity/group FK、unique(identity_id,activity_id,group_id)、verified_at、verified_credential_revision、revoked_at可空；建立時必須同時有有效history session與對應group session。每人各自驗證，不因一組某成員已Google登入就授權其他帳號。unlink立即撤銷該關聯，活動原資料不刪；解除須指定membership_id並驗證該identity owner。若同帳號一場有多個合法關聯，活動詳情須選明確membership，不把另一組資料混入。已結束無有效原會話／關聯者不能只靠組名認領。

`history_session`：token_hash PK、identity_id FK、role teacher|student、expires_at（8h）、revoked_at；獨立cookie/path，不代替原teacher/group cookie。登出撤銷該角色目前身分與組會話、清草稿，但不刪持久歷史關聯。

OIDC pending intent僅記憶體：id/state hash、nonce、PKCE verifier、purpose login|teacher-link|group-bind、initiator role、browser_generation、可空 initiator_session_hash／credentialRevision（依下方 purpose 矩陣）、允許的returnTo、固定callback／clientId、browserNonce hash、expiresAt。上限200、10min；成功／取消／失敗均消耗，重啟要求重新授權。token驗證後丟棄Google token；永不回傳給前端或寫log。

## 8. DisplaySelection／Outbox／destination resources

`display_selection`：activity/question PK/FK、source_submission可空、desired_value_json、desired_revision≥0、formal_result_revision、state pending|synced|blocked-capacity|blocked-auth|blocked-unknown|disabled、last_verified_revision可空。只有來源／文字／暫定標記改變才加desired；未關題任何有效答案一律pending投影，關題後依公開判定取最早未錯者，全部錯／無候選期望為typed baseline。

`display_outbox`：activity＋spreadsheetId＋sheetId PK、desired_generation、processed_generation、next_attempt_at、state waiting|running|blocked|idle。同目的地合併最新期望，不無界累積工作；全域最多32個waiting活動、1個外部執行，blocked-capacity資料仍持久存在並由掃描器補排。每次只固定一個immutable plan，不在writer內等待Google。

擴充 `verified_export`：purpose display|formal，舊列default formal；selection_revision可空（保留欄位，不作多格確認依據）、display_generation可空、publication_version可空；display操作須固定display_generation及逐格版本快照，formal與舊列無此世代。沿用operationId／fence／60s lease／15s renew／mutationIssued／typed cells與審計。status pending→success|failed|unknown；unknown只有可信終止證據＋全格／版面讀回才能結案，不能因lease到期或一次讀回吻合解鎖。

`sheet_destination_reservation`：spreadsheet_id＋sheet_id PK、owner_activity_id FK、reservation_revision、enabled_at、released_at可空；啟用展示時取得，持有到展示停用／活動結束且全部I/O已查證，再由owner明確釋放。另一活動不得正式寫入或啟用展示；不自動接管原基準值。

`sheet_destination_blocker`：spreadsheet_id＋sheet_id＋source_kind＋source_id 複合PK，source_kind=verified_export|export_attempt，reason pending|unknown；來源存在性由對應trigger／writer驗證，不能用只指向verified_export的FK漏掉舊表。同分頁可有多個既有blocker；遷移收集 verified_export 與舊 base/legacy 的 export_attempt 兩類 pending/unknown，不任選一筆。所有後續舊／新formal與display claim都進同coordinator查reservation及blockers，必要時409。操作鎖屬當次I/O，目的地保留屬整段展示，不能互換。

舊回應只更新該舊plan的審計與已確認值；不能把新desired標synced、解開別場鎖。desired在I/O期間改變則完成並查證舊plan後再排最新；unknown期間只合併期望、不發新變更。006display鎖允許本地judge／batch／undo並產生新desired；formal鎖仍阻止改判，舊活動保持原語義。formal手動寫回須先暫停展示排程且排空in-flight，核對當前版本，再用同資源claim。

## 9. Migrations／backup invariants

- 006只追加到registry，更新其一致備份清單；不編輯001–004 SQL／checksum，不給歷史活動補006規則、密碼、身份或速度ledger。
- question重建採research R2流程；保留既有schema相關FK／trigger／index，明欄copy且對照每列、原分數／receipt／version；在foreign_keys恢復後再次foreign_key_check，成功才listen。
- one_open_unit及group插入trigger變更必須舊限制回歸；相關新rules刪改在開始後由DB／writer雙層禁止，不能用刪rules繞過多open。
- failed migration／中途斷電／重啟／再跑／checksum差異皆有案例；正式資料回復用遷移前備份，不能讓不識新schema的舊執行檔直接啟動新版DB。

## 10. 分析修正：版本、回呼與計分狀態（U1／U2／U3）

### U1 每題版本與每分頁世代

- `desired_revision` 僅屬某題；同一 writer 交易中若該目的地任何題的來源／文字／暫定標記改變，該 `display_outbox.desired_generation` 加1（同交易多題只加1）。無變更不加，不能將不同題的 revision 比大小。
- display操作持久固定 `display_generation=G`，新增不可變 `display_plan_item`：PK(operation_id,question_no)、FK到操作及本場題目；spreadsheet_id/sheet_id/row/col、expected_desired_revision、source_submission可空、typed_before_json、typed_expected_json、provisional_marker、verified_value_json可空、verified_at可空。同操作座標唯一；涵蓋該分頁全部已綁定的 display_selection，實際變更只寫必要格，但所有計畫目標均讀回核對。無mapping不得建item；值／標記需等於快照的實際寫入表示，不能回查最新desired組plan。
- 成功讀回只把該item的版本／typed值記為已驗證證據。`last_verified_revision` 可記該題舊版r，但只有目前 desired_revision仍等於r且來源／expected值／標記均匹配時，CAS才把該題標synced；已變為r+1者保持pending。舊結果不能回退較新的驗證證據。
- `processed_generation` 僅在G整份plan所有目標讀回成功且具終止證據後前進至G；不代表最新desired已處理。只有 processed_generation=desired_generation、每題均synced且無pending/unknown操作，outbox才idle；否則合併排最新世代。逐格失配不得宣告整份成功；可能已送出的不明操作保留unknown及目的地屏障。重啟從持久plan/items恢復，不靠記憶體重建。
- 例：G=7快照Q1/r4、Q2/r2；I/O中Q1→r5、G→8。G7成功只能確認Q1/r4與Q2/r2；Q2可synced，Q1仍pending，processed=7<desired=8。後續G8完整查證後才能全場已同步。formal仍固定resultRevision，不能拿display_generation代替。

### U2 OIDC purpose 與發起證明

所有purpose都驗一次性state、browserNonce、browser_generation、PKCE、ID token與安全returnTo。browser context僅短效記憶體、由callback cookie nonce關聯；各角色登出、切換帳號／組別均撤銷該瀏覽器角色的pending intents並增加browser_generation，含尚未有角色會話者。重啟失去intent一律重新登入；不將nonce或session原文記log。

| purpose | 發起／回呼必要條件 | 可空欄位與成功權限 |
|---|---|---|
| login（teacher/student） | 不要求teacher/group會話；有既有history session時保存其hash並重驗未撤銷／換帳號，無history時只驗瀏覽器證明 | initiator_session_hash、credentialRevision可空；只發history session。teacher須sub已連結teacher，否則不建立管理權；student未綁組可登入但歷史為空，不能作答 |
| teacher-link | 必須同一有效teacher session、owner與發起世代；撤銷／過期／換身分拒絕 | session hash必填、credentialRevision空；只連結該teacher，不依email合併 |
| group-bind | 必須同一有效group session、activity/group與credentialRevision；reset／登出／切組／過期拒絕；已有history時Google sub必須相同 | session hash與credentialRevision必填；只綁發起時那組；無history可在成功後依本次已驗Google建立history再綁，不能由callback任選group |

回呼不依賴跨站未送達的Strict角色cookie，以上session hash指向伺服器紀錄驗證，不放寬cookie設定。其他組的密碼重設不撤銷無關login；group-bind那組reset必須拒絕。

### U3 自動原判、有效判定與版本

| 事件 | 有效判定／帳本 | 版本與發布 |
|---|---|---|
| 首次接受完整提交 | 全部judgment=pending/revision0、score state兩分0/revision0；單選另存original_status，簡答無automatic原判。老師原判預覽不算正式成績 | 各受影響小題submissionRevision各+1；resultRevision/publicVersion不因隱藏原判增加；完整題組同交易 |
| 首次close／end／expire | 同交易將新關單位的單選原判套入judgment、revision由0→1；簡答仍pending。所有判定先套完，再各題重算全組押注／速度分與正式結果，寫差額ledger | 一個命令即使關多單位／20子題，也只在有效判定變更時將resultRevision+1一次；每個分數state實際變更才scoreRevision+1，僅非零delta寫entry。發布新關單位，各unit發布revision由0→1；可公開內容改變才publicVersion+1一次 |
| 關題重播／close與expire競爭 | 已關單位不再套原判、不覆蓋人工判定 | receipt重播回原結果；無新變更不增版本／帳本；不同請求重關依既有階段規則拒絕 |
| 關題後老師改判／batch／undo | 原判不可變；以目前judgment及版本作CAS、只結算差額，老師可改回pending；不再自動套原判 | 有效變更的命令resultRevision+1一次；受影響公開結果隨之更新；同狀態不增版本 |

關題交易須先完成計分與發布，下一sequential開題再取已判押注＋已確定速度分的最低分快照；all仍只使用開始時前場固定資格。未關單位不參與已發布總分或新確定計分；open展示一律待確認。


實作表示補充（2026-11-23，§8 display_selection）：暫定marker為1的候選實際格值以`[待確認] `前綴加原答案；已關題且有效判對候選移除該前綴。無候選使用原typed baseline，不附加暫定字串。此具體字面表示不改候選、公開或正式結果規則，期望文字及marker均參與desired變更判斷。即時展示完整流程尚未啟用，實作狀態見acceptance.md。
