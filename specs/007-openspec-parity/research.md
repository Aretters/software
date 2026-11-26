# Research: 007新活動固定第2版

日期：2026-11-25。僅使用本機程式與文件唯讀研究；未連外查PR／部署，未執行真人資料或功能測試。兩份研究覆核分別處理建立意圖／重播與所有入口／資料相容。

## R1 共用新建立政策

**Decision**: 新首次建立由writer內共用create-policy執行，缺省為classroom-v1／edition2，UI移除checkbox；普通、課程與Demo同一規則。明確舊版只可用於已存在成功操作的合法重播，不可新建。
**Rationale**: Prepare.tsx仍依checkbox決定payload，prepare-routes.ts省略rulesVersion會走createActivity；teaching-engine.ts核心省略edition仍取1。只改UI會留下舊HTTP分支。
**Alternatives considered**: 只刪checkbox不改server會留下可繞過路徑；把DDL DEFAULT改2會污染舊列及歷史seed，違反既有活動保護。

## R2 先查原操作，再套當前預設

**Decision**: 凍結三類歷史解析器，成功重播在當前授權、結構檢查後、首次新建政策前處理。新receipt另用activity-create-v2；絕不重寫舊摘要或原回應。
**Rationale**: teaching-engine.ts的classroom-create摘要中，省略edition按原預設1計算；直接改預設2會誤判相同舊payload。prepare.ts的create-intent保存的是profile／duration JSON、名稱在create_operation；不能套同一SHA256格式。
**Alternatives considered**: 用新預設驗所有舊hash會誤拒；只比名稱或一律忽略edition／duration會吞掉異意圖；以目前activity可變欄位重建原意圖不可靠。

| 原receipt契約 | 核對方式 | 不允許事項 |
|---|---|---|
| classroom-create | 原canonicalDigest：actor、operation、name、profile=extended、duration、rulesVersion；原省略edition取1，只有2加入rulesEdition:2 | 不用今天新建預設2重算舊省略payload |
| create-intent | create_operation原name＋原JSON `{profile,durationSeconds}`；沿該舊契約已確認的extended／null省略預設；明示base須與原意圖相同 | 不拿活動目前timer或名稱代替原意圖、不接受classroom欄位混入 |
| 更早名稱限定列／無receipt | 僅允許原名稱及requestId的最小要求；不得帶無法核對的profile、duration、rulesVersion、edition | 不補造缺失意圖；無法證明內容則409 CREATE_INTENT_UNVERIFIABLE |

相同原意圖的語意由其原契約決定，不宣稱保留無從知道的原始JSON欄位順序。跨改版重播範圍是活動與原成功紀錄仍存在的情境；原刪除活動會移除相關紀錄的契約不變，不新增可找回已刪資料的承諾。

## R3 課程scope必須持久核對

**Decision**: trusted scope為standalone或course(courseId)，新digest與回應快照保存scope；既有courseId亦核對。任何普通↔課程或不同課程的teacher/requestId重用回409，不補掛或轉掛。
**Rationale**: courses.ts目前共用createClassroomActivity摘要卻不含courseId，然後UPDATE course_id IS NULL並回本次courseId，可能把重播活動掛錯課程。這是FR-023「不同意圖／無權」與既有008 owner責任的一部分。
**Alternatives considered**: 每course新設request主鍵會避開既有唯一性並可能重建；重播時補課程欄位會改動既有活動。沿現有teacher/requestId主鍵即可，不需新migration。

## R4 已發布SQL與舊政策保持

**Decision**: 001～008及007的rules_edition DEFAULT1保持原bytes；不新增migration、不掃描升版。新交易顯式INSERT2；既有read／start／submit／result依原rules列和edition。
**Rationale**: DEFAULT1用於舊資料相容，並不是新活動產品預設。已建立但prepare的活動同樣受憲章2.0.0保護。
**Alternatives considered**: 全域UPDATE或開始時補版會改算舊題；修改已發布SQL會造成checksum錯誤；以bonus_profile=extended推定2也會誤改004及006活動。

## R5 前端pending建立意圖不能改寫

**Decision**: 新UI只建立2；舊sessionStorage pending保持原payload與UUID，顯示原操作重試。若它從未成功且要求舊版，server清楚拒絕，使用者明確發起新的第2版操作才換UUID。
**Rationale**: Prepare.tsx以buzzer-create-<teacherId>保留失聯建立要求；在送出前強制補edition2會把原成功edition1的重播改成異意圖。
**Alternatives considered**: 刪掉所有pending會喪失對帳；自動換UUID重送可能多建；保留版次選擇checkbox違反新需求。

## R6 安全、範圍與回應契約

**Decision**: 現行session／teacher grant／course owner在writer重驗，結構4KiB／UUID／名稱／時間限制保留，未知欄位拒絕。新建和重播均零Google I/O，原寫回保護不動。普通201/200，課程沿008維持200。
**Rationale**: 新預設不是授權擴張，尤其有效teacher cookie不等於助教有教師建立資格。外部網路或scrypt不能占建立writer交易。
**Alternatives considered**: 靠前端移除選項或只在HTTP檢權會留下排隊後撤銷漏洞；為統一201修改所有course run回應會擴大無關範圍。

## R7 Fixture與工具版次明示

**Decision**: bonus/app、scoring/http、enhancements/http與flow中的舊版建立改用隔離歷史seed，保存實際舊contract／receipt。新版verify-classroom與display-timing明示2。負載新增rules-edition參數分離歷史1與新建立2，輸出實際edition。
**Rationale**: 多個fixture靠POST省略參數產生004／0061；新政策後不能保留測試專用公開開關，亦不能把舊分數斷言改成2而稱相容。沒有獨立Demo腳本，Demo沿老師UI。
**Alternatives considered**: 放寬正式入口允許測試建立1會違規；偷偷保留DDL缺省1並把負載標2會誤報；本修訂不升級框架或增加服務。

## 結論

建立政策、重播格式、scope、schema及UI重試均已作決策，無需新增使用者澄清。後續依新T031～047建立失敗案例再實作；原T029人工驗收、共同確認與既有未完成門檻保留。

## R8 U1：歷史課程入口轉換器

**Decision**: 先驗可信scope及原course_id；舊course外部{name,requestId}重建舊wrapper固定classroom-v1／2，再用原classroom-create摘要；standalone保留省略=1。先轉換再digest，但不得更改原receipt。
**Rationale**: courses.ts舊wrapper注入2，外部省略不等於內部省略1。單用receipt kind不足以分辨入口語意。
**Alternatives considered**: 全部套省略1會誤拒課程；全部套2會破壞一般舊1；只比名稱會吞掉異意圖。

## R9 I1：永久刪除界線

**Decision**: 不增加永久建立墓碑；原活動及成功紀錄均存在才可重播。刪除後相同UUID的直接API要求按新建立處理（新2可成功、明示舊版拒絕），不是復原。UI知道已刪／404後停止自動重送，明確新建才換UUID。
**Rationale**: activity-delete刪除所有activity_id關聯、create_operation與receipt，activity_deletion僅是交易暫時標記；現有資料無法辨識刪除後的所有UUID，不能承諾永久防重。
**Alternatives considered**: 永久UUID墓碑需要新schema、保存與刪除政策，超出此相容修訂；假稱查不到紀錄也能辨識已刪操作不成立。

## R10 U2與使用者補充：公布分數優先／題組負載

**Decision**: 新建立政策來源的第2版逐題freezePriority改取teaching-snapshot.ts的publishedScores同一資料集，保存public_version；版次1與歷史第2版不改（來源分派見R11）。整組收件、計分與單一正式得主已有程式，追加回歸而非重作。第2版負載payload與oracle使用整單位共同wager及head-only計分；第1版保留原oracle。
**Rationale**: priority-snapshot.ts現查全部score_component_state，與publishedScores篩已公布單位的規則不同；未公布判分可能影響優先。現enhancements-mixed送兩小題不同下注且逐題計分，不能僅切建立edition就稱第2版負載。
**Alternatives considered**: 使用未公布分數違反本次規則；全題改本場逐題最低會改既有FR-014；重寫全部計分會擴大風險。

以上決策已定義正常、邊界及相容驗收，沒有未決技術選型；共同確認與真人驗收不代勾。

## R11 U3：以建立來源保留舊第2版優先算法

**Decision**: 舊第2版未開題沿原全部score_component_state加總及result_revision；已開快照不變。新來源才用publishedScores／public_version。來源從create_operation連到相同activity_id/request_id且teacher_id=owner_teacher_id的activity-create-v2原成功receipt及回應快照推導；固定2快照合法者為fixed-v2-published，舊kind／無標記historical，宣告新kind但損毀則開題拒絕POLICY_ORIGIN_INVALID。
**Rationale**: rules_edition=2不足以分辨改版前後；現規劃的新kind在首次建立交易即存在，歷史重播不改原kind，可不加schema、時間門檻或遷移而保護尚未開題的舊活動。現有create_operation與operation_receipt主鍵可完成精確關聯。
**Alternatives considered**: 對所有2版套新算法會改舊活動；部署時間比較會受重啟／資料搬移影響；追填新receipt或改舊kind會破壞歷史意圖。新增schema／edition3沒有必要。

## R12 I2：執行順序與負載分工

**Decision**: T031～034 → T035～040 → T045 → T046 → T047 → T041～043 → T044為唯一順序；T040準備舊1／歷史2／新來源2的負載資料與oracle，T047接入優先競爭，T043執行並分來源記錄。
**Rationale**: T045先捕捉新舊2分派錯誤，T046修正，才能可靠完成整合及總回歸；T044不得先於新規則驗證結束。
**Alternatives considered**: 只依任務數字或章節順序會提早完成T044；重編既有ID會使驗收引用失效。

無未決技術選型；此輪只設計與文件同步，功能測試及共同／人工門檻仍未通過。

補充實體核對：unit_priority_snapshot實際欄位為score_basis_version（不是先前文件誤稱的source_revision），沿原欄位保存分來源的版本，不新增欄位。publishedScores公開回應沒有groupId；抽共用內部公布分數查詢保留groupId供資格快照，公開回應仍投影原白名單，不增加內部ID。來源關聯同時驗create_operation.teacher_id=activity.owner_teacher_id，避免其他操作或擁有者紀錄誤判。
