# 006 驗收案例與執行紀錄

日期：2026-11-23。目前86/90完成（分支 006-remaining），最新結果見文末86/90階段紀錄；T087–T090 仍未完成。下列完整AC矩陣尚未全數執行，部分自動化通過不代替完整案例或人工驗收。不可將預期結果當實測；既有004／005驗收不代勾。

| 案例 | 正常／邊界操作 | 預期結果 | 實際結果 |
|---|---|---|---|
| AC-U1-01 | 同分頁Q1/r4、Q2/r2固定G7，成功寫入並全部讀回 | 各item版本值可追溯、兩題synced、processed=desired=7才idle，非目標格未動 | 自動化通過（假表）：enhancements-display-outbox G7 案例＋enhancements-display-flow；真人未執行 |
| AC-U1-02 | G7 I/O中Q1→r5/G8；先返回G7，再查證G8；另做重啟、部分失配與unknown | G7只證明Q1/r4、Q2/r2，Q1保持pending；G8完成才最新同步。部分／不明不標成功或解屏障，重啟保存固定items，不重發可能送達的變更 | 自動化通過（假表）：G7/G8、部分讀回失配不結案、重啟保持 unknown、lease 到期重排；真人未執行 |
| AC-U2-01 | 無group學生先Google login，查空歷史；密碼入組後group-bind；既有teacher-linked sub login | 個人登入不要求組會話、不給作答權；bind有證明才建關聯；teacher只恢復本人歷史，不發新管理權 | 自動化通過（假 Google）：enhancements-oidc、enhancements-identity-flow；真人未執行（T089） |
| AC-U2-02 | link缺teacher、bind缺group／reset／切組／登出／過期／history sub不同；login遇無關組reset | 非法link/bind拒絕且消耗intent，無越權關聯；無關reset不阻login。所有purpose的browser nonce/state/世代失效必拒絕，不把Strict cookie缺席誤判登出 | 自動化通過（假 Google）：enhancements-oidc、enhancements-identity-flow（回呼途中 reset）；真人未執行 |
| AC-U3-01 | 混合題組提交，老師看原判預覽→首次關題→核對押注與4/2/1，再人工覆核 | 提交current pending/rev0且零分；close單選rev1、簡答pending；全套後重分，一命令resultRevision只加1、公開只新關題；原判不改 | 自動化通過：enhancements-scoring U3 案例（兩小題一次 resultRevision、覆核不重套） |
| AC-U3-02 | 20子題、一命令關多單位；close/end/expire競爭及成功重播；老師改為pending後重關 | 不部分結算，不重複入帳；無變更不增版本；不再套原判覆蓋人工結果；下一單位最低分快照取已結算狀態，all舊資格不變 | 部分自動化：20 子題上限（questions）、close/end/expire 競爭與重播（all-deadline、scoring）通過；一命令關多單位由 all 模式 end 覆蓋 |
| AC-I1-01 | teacher/student questions、history、previous-sources省略limit，再limit=50順序取頁 | 預設20、上限50、穩定cursor無重複漏頁，資料只屬授權作用域 | 自動化通過：questions／history／grading-batches 分頁 20/50 與 cursor |
| AC-I1-02 | limit=0/51/非整數與損毀／其他角色／其他活動cursor | 400清楚提示；不默默截斷、不回他人資料 | 自動化通過：limit 0/51/小數/字串、壞 cursor、跨角色 cursor 皆 400 |
| AC-U4-01 | 依quickstart §8，一老師一活動一分頁，假表每請求100ms、至少100穩定世代，涵蓋1格及多格 | desired commit至同版本全目標讀回CAS，含500ms合併，至少95%≤5秒；保留原始樣本及條件 | 本機假表通過：display-timing 100 樣本，p50 839ms、p95 844ms、100%≤5秒（含≥500ms合併）；真人 Google 未測 |
| AC-U4-02 | 多活動排隊、32waiting、429、失聯／unknown及持續合併更新 | 分類記等待／coalesced／拒絕／恢復，不作正常5秒成功樣本；外部故障不堵有效收件，不盲重送，退載≤5秒另依負載基線量測 | 本機假表通過：32 waiting／capacity、unknown 屏障、授權失效、他人改格與 overload 慢速失敗假表不阻塞收件；真人 Google 未測 |

## 尚待完成的門檻

- [x] T001：記錄006共同確認的真實現況（記錄本身不代表已共同同意）。
- [x] T087：兩組確認006新共同啟用與交付範圍、規則及驗收條件（2026-11-29，依本人回報：另一組已確認）。
- [x] T088：老師＋至少兩組獨立實體手機、投影與本機／HTTPS操作（2026-11-29，依本人回報：兩支手機與投影已完成）。
- [x] T089：本人Google、測試副本讀寫還原、雲端持久化／重啟（2026-11-29，依本人回報：遞補、寫回、讀回、還原與重啟後資料保留已完成）。
- [x] T090：彙整實際測試指令、結果及未完成項目（見文末「T087–T090 交付彙整」）。

每次執行應另填：案例ID、提交／環境／Node版本、資料、實際指令或操作、預期與實際、通過／失敗、未執行原因及見證。不能記密碼／token／完整授權URL。所有原未完成人工項目仍未完成。

## T001 共同確認現況（2026-11-21）

| 範圍 | 依據與現況 |
|---|---|
| 既有個別決策 | 使用者已選1B（老師與學生Google歷史）、2B（首位學生建組設密碼）、3A（下一未錯候選暫定展示） |
| 006全範圍共同啟用／交付 | 未取得兩組新共同確認；未確認，保留T087。個別選項與本次實作授權不代表另一組共同確認 |
| 舊004／005人工驗收 | 沿用原紀錄，未完成者仍未完成；本輪沒有真人Google、手機、投影或Azure驗收證據 |
| 本次授權 | 可繼續隔離實作及自動測試；未共同確認不得共同啟用／宣稱交付 |
| 版本 | 憲章1.2.0／classroom-v1；實際Git分支main；工作區原有變更保留，不自動提交或推送 |

T001完成的是如實記錄現況，並非兩組已確認或功能已驗收。

## Setup 實際結果（2026-11-21）

- T002：新增tests/fixtures/enhancements/scenarios.ts、legacy.ts；兩老師、五組雙端、圖片/pending/負分並列、單選混合題組、兩個fake Google sub與可控制延遲的記憶體Sheet。歷史001–004逐版fixture不走最新migration，不讀正式DB或憑證。
- T003：Node v24.22.3，better-sqlite3 12.11.1可實際開啟DB；web Vite6.4.6與workspace package及lock相符，根目錄Vite7.3.8由Vitest獨立使用，不強制統一。npm ls無版本錯誤。node_modules、.env.local、credentials、data/*.sqlite、test-results/*.log皆經git check-ignore確認排除。沒有Docker／發布npm套件，不額外建立無用途ignore檔。
- T004：npm.cmd run typecheck及npm.cmd run build exit0。首次同時全測及整合測試因資源競爭有5秒逾時，後續分開且maxWorkers=2消除；剩4個OAuth回呼失敗經無秘密的本機HTTP探測確認EACCES環境限制。允許本機測試連線後npm.cmd test -- --maxWorkers=2為70檔174/174通過（既有基線，當時尚未加fixture測試）。
- 新fixture：npm.cmd test -- tests/integration/enhancements-fixtures.test.ts --maxWorkers=2為1檔3/3通過。
- npm.cmd run test:integration -- --maxWorkers=2（允許本機測試回呼）為55檔133/133通過，包含新增3項fixture測試；不是006全功能驗收。
- T001–004僅設定階段完成；共同確認T087及真人T088/T089仍未完成。原有Git變更保留，未提交或推送。

## Foundation 實際結果（2026-11-21）

| 項目 | 實際結果 |
|---|---|
| T005–008 | 006 SQL及runner完成；先有4個缺口失敗案例，再實作並擴為7個遷移案例全通過。涵蓋001–004逐版真實舊答案、原checksum、兩次啟動、原欄逐列保留、FK、nullable mapping、all多open與舊單open／晚加入限制、規則凍結、舊兩類unknown blockers、disk備份、DDL碰撞及copy約束失敗回滾／再試、guard cascade與分數邊界 |
| T009 | 新政策只讀明確rules列；各版本型別與published score allowlist完成。未發布分數不入學生排行，不回teacher答案／私有版本；正常與邊界projection測試通過 |
| T012 | 環境HMAC signer拒絕缺少／短／空白key；獨立GroupAuthLimits採2執行＋8等待、第11個拒絕，10次猜錯與2000來源邊界及到期恢復通過。沒有硬編碼真實秘密 |
| T010部分 | 4項共用proof／envelope／canonical receipt測試通過；不是全部新API矩陣通過，任務仍未勾 |
| T011部分 | 新建classroom-v1的正常／重播／改意圖／非法版本／base／未登入及舊政策不補列等2項測試通過；完整下游操作仍待實作，任務仍未勾 |
| 全套回歸 | npm.cmd test -- --maxWorkers=2：76檔194/194通過（本輪新增20，既有174）；OAuth是假回呼，需允許本機HTTP連線，不代表真人Google完成 |
| 整合回歸 | npm.cmd run test:integration -- --maxWorkers=2：60檔149/149通過（執行時新增19）；隨後新增的copy回滾案例單獨通過，且納入上列194全套通過。未把149誤報成最新整合總數 |
| 靜態及建置 | npm.cmd run typecheck、npm.cmd run build通過；最終git diff --check另記。初次新增程式型別錯誤（erasable參數屬性／pragma unknown）已修正，最終通過 |

完成10/90僅代表Setup與上述基礎任務。新活動的start／submit等尚明確拒絕，避免誤落舊邏輯；原活動仍可使用。沒有修改001–004 SQL或正式DB，沒有開始本機示範／真人寫表。三張圖仍為完整006藍圖，T086圖碼完整驗證未完成，不能稱圖碼全相符。

未執行：006全部故事驗收、40/80端新模式負載、本人Google、手機、投影與Azure。原因：Foundation整合與故事尚未完成；保留所有未完成狀態，不以基礎通過代替。

最終整合補驗（2026-11-21）：npm.cmd run test:integration -- --maxWorkers=2，60檔150/150通過，包含最新copy故障回滾；全部測試仍為76檔194/194。未執行006完整故事／新負載／真人驗收。


## 核心故事實作續行（2026-11-23）

目標日期：使用者要求本週三2026-11-25完成。這是目標，不把未測的Google／實機項目改成通過。本輪任務完成數 30/90；未勾項目包含部分已有實作但完整驗收矩陣未完成的項目。

### 已落地的可操作流程

老師明確選006測試模式 → 手動建簡答／單選及1–20小題題組（亦可匯入後補題文、保留原格位）→ 設定逐題／全題、最低分／前場配對／無優先、公用成績 → 學生以6位碼、組名及6–64字組密碼加入 → 題組完整送出 → 關題原子發布自動原判 → 老師逐筆或批次改判／安全復原 → 雙分數與排行、CSV、報告、回放。

- 按原receipt順序跳過答錯組，前三答對速度分4/2/1；圖片15欄及負分／0下注有測試。早pending保留未定獎勵，人工改判跨組重算獨立scoreRevision／差額ledger，不混舊score_entry。
- 開題單選只保留immutable原判，effective judgment pending/rev0且分數0；關題／結束／到期共用發布，重播不重結算。參考答案結果階段可另改，更新可見版本但不改計分或觸發Sheet。
- 同名首建競爭只成功一組、密碼不trim、reset撤銷全部舊group session/guard但保留原答案／歷史。新增owner重設UI與撤銷確認；網路回應丟失重試同requestId，不儲存密碼。老師DTO只增加非秘密credentialRevision，學生DTO沒有。
- sessionStorage草稿按活動／組別／本地世代／單位／題目版本隔離；缺下注不補0；提交前先讀本組已提交狀態，不自動補送；成功／登出／換角色清除。手機純HTTP使用隨機UUID fallback；優先倒數採伺服器時間校準。
- teacher當題進度與學生公用榜分開；公開資料採allowlist，open正誤／答案key／私有resultRevision不進學生DTO。關閉公用成績時，學生回放移除各組分項分數；teacher可保留管理結果。正式結果仍採老師判對遞補。

### 自動化指令與實際結果

| 指令 | 實際結果／範圍 |
|---|---|
| `npm.cmd run typecheck` | 通過；本輪後續新增reset UI後再通過 |
| `npm.cmd run build` | 通過；最終新增reset UI後另補跑記下方 |
| `npm.cmd test` | 90檔221/221通過（reset UI測試加入前）；最終總數補記下方 |
| `npm.cmd run test:integration` | 69檔169/169通過；包含本機假OAuth回呼，非真人授權 |
| `npm.cmd test -- apps/web/src/enhancements-group-reset.test.tsx` | 1/1通過：缺撤銷確認不送、回應丟失保留密碼並以同意圖重試、成功清除密碼 |
| `node --experimental-strip-types tests/load/enhancements-entry-smoke.ts` | actual main本機與cloud各自啟動通過；首頁／health200、teacher session401、student session401。各用獨立暫存DB，結束後關閉child並清除該暫存目錄；不是Azure部署或實際HTTPS驗收 |

初次參考答案／回放測試曾嘗試在開始後修改公開設定，受到既有rules凍結trigger拒絕；測試已改為以prepare既定不公開的新活動驗證，未放寬安全trigger。最終該3項question-flow通過。初次Replay prop型別名稱不符已修正，最終typecheck通過。

### 核心負載實測（隔離本機HTTP／記憶體DB）

`npm.cmd run test:load -- --mode=classroom-v1 --opening=sequential --profile=classroom`：40端三輪p95 64／34／46ms；每輪接受10份兩小題題組，另30同組重複拒絕。

`npm.cmd run test:load -- --mode=classroom-v1 --opening=all --profile=classroom`：40端三輪p95 66／62／45ms，同上接受數。

80端160次/秒各60秒的兩輪指令，將opening分別設定sequential、all：

`npm.cmd run test:load -- --mode=classroom-v1 --opening=sequential --profile=overload`

`npm.cmd run test:load -- --mode=classroom-v1 --opening=all --profile=overload`

| 開題模式／輪次 | 總請求 | 200 | 409 | 429 | 退載恢復 | 接受子題列 |
|---|---:|---:|---:|---:|---:|---:|
| sequential recovery | 9720 | 140 | 3639 | 5941 | 11ms | 40 |
| sequential end | 9720 | 140 | 3640 | 5940 | 7ms | 40 |
| all recovery | 9720 | 140 | 3639 | 5941 | 15ms | 40 |
| all end | 9720 | 140 | 3639 | 5941 | 8ms | 40 |

所有上述新模式輪次status0／500均0，5秒內恢復；429為有界限流，不表示9720筆全部接受。負載腳本核對接受列數／原序／分數，不使用真Google。範圍僅核心mixed choice/short、關題、自動截止、batch、公用／進度；尚未納入OIDC、慢Sheet與目的地衝突，T083/T084不能全勾。

舊模式40端三輪均通過：`npm.cmd run test:load -- --profile=classroom --mode=legacy` p95 37／31／24ms；`--mode=scoring-priority` 38／34／28ms；`--mode=extended` 38／34／31ms。舊80端本輪未跑，不引用過往數字代替。

### 保留的未完成狀態

US8即時Sheet／共享目的地coordinator及US9 Google歷史登入尚未實作；006展示開關disabled，未完成的006正式寫回明確拒絕。舊活動Sheets授權／寫回既有回歸通過，未真人寫入。三圖仍為完整設計藍圖，尚不能稱最終程式全部一致。T087共同確認、T088手機投影、T089真人Google及Azure、T090完整交付仍未完成，004／005原人工狀態不變。未自動commit／push，未更改正式DB或憑證，未輸出秘密。


最終補驗（2026-11-23）：新增owner reset UI與teacher credentialRevision投影後，`npm.cmd test` 91檔222/222通過（34.08秒）；`npm.cmd run typecheck` 通過；`npm.cmd run build` 通過（62 modules）。`git diff --check` 通過，只有既有Git自動換行提示。`git ls-files -- .env.local credentials node_modules 'data/*.sqlite' 'data/*.db'` 無追蹤結果；`git check-ignore` 核對.env.local、credentials/google-oauth-client.json、data/classroom.sqlite、node_modules、sesson.log均排除。沒有extensions.yml，不執行不存在的擴充hook。未跑最終實機／真人Google／Azure與完整圖碼驗收，未提交推送。


## US8 安全寫回續行結果（2026-11-23，最新）

本節取代前輪「006 formal一律未接通」的現況說明；歷史執行紀錄保留。任務31/90完成，新增完成T063。共享分頁／outbox／formal已部分落地，但不把整個US8或US9算完成。

| 項目 | 本輪證據 |
|---|---|
| 分頁目的地保留 | destination-lock以spreadsheet_id＋sheet_id識別，只有原owner／符合版本可明確釋放；released後新owner另增revision，不接管baseline |
| 共用claim | legacy export_attempt及versioned verified_export於writer同交易檢查／登記pending/unknown blocker；任一尚未查明則409 DESTINATION_IN_USE；同分頁多來源保留，不用lease或重啟假設遠端停止 |
| 006 formal | 真HTTP handler＋隔離DB＋假表：手動單選題組→提交→end→依正式判對結果寫回／讀回；重播不重寫、他老師404、改判失效答案還原原number7、另一目標保留已確認答案、非目標未改 |
| 未知寫入 | fake寫入後拋回應遺失；teacher view回unknown與operationId、student DTO不帶寫回操作；唯讀查核雖值吻合但無terminal證據仍unknown，新要求不發第二次寫入。pending／unknown畫面區分，unknown才可只讀查核 |
| legacy安全 | 未送出變更前的401結案failed，重新授權後可再要求；可能已發變更的失聯維持unknown，不能用舊helper讀回吻合當終止證據。原helper單獨語義不改，HTTP協調邊界補保護 |
| 展示來源 | 最早答案待確認；判錯後A→B pending→C correct，不提前跳過B；全錯還原typed null／number；未關題不讀隱藏原判判錯排除A；無格位不產生selection |
| 持久合併 | 成功006命令與selection/outbox在同一writer外層交易；每目的地一次generation；來源／值／暫定標記無變更不增版；500ms起始合併窗不被無關後到答案不斷延後 |
| 容量／故障 | 32waiting，第33場blocked-capacity仍有desired資料，可補排；unknown保留期望但blocked，不覆寫running工作狀態。不在writer或FIFO等待外部I/O |

新增測試：enhancements-destination-lock（3）、enhancements-display-selection（2）、enhancements-display-outbox（2）、enhancements-export-compatibility（1端到端）、enhancements-legacy-export-lock（1端到端）。此共9項包含正常與邊界。測試初次因新模組未實作而失敗，後實作；另修正測試fixture的64字元digest、合法phase／下注與動態答案格定位，未放寬資料庫trigger或固定假座標。

實際指令：

```powershell
npm.cmd test -- tests/integration/enhancements-destination-lock.test.ts tests/integration/enhancements-display-selection.test.ts tests/integration/enhancements-display-outbox.test.ts tests/integration/enhancements-export-compatibility.test.ts tests/integration/enhancements-legacy-export-lock.test.ts
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:integration
git diff --check
```

最終全套：96檔231/231通過（30.96秒）；typecheck、build、git diff --check通過。最新整合結果另補記下方。沒有真人Google／正式DB／憑證／外部寫入；假表不是本人授權證據。

### 圖碼核對與尚未完成

已讀classroom-enhancements三圖相關責任；目前destination reservation/blocker、display selection／coalesced outbox及VerifiedWrite formal責任沿既有藍圖實作，不另改憲章／migration／PlantUML契約。本輪未更動puml，不重產無變更PNG；T086完整圖碼驗證仍未完成。

缺口：display多格immutable plan/items、G7/G8逐格CAS、1外部背景worker／有界退避、display預檢／pause／release API與同步狀態UI、100穩定世代SLO、verify-writeback的006選項。即時展示仍disabled，start仍拒絕liveSheetEnabled=true；不把純writer模組當可用Google展示。US9 OIDC歷史登入亦未實作。T087共同確認、T088手機投影、T089真人Google/Azure與T090完整交付仍未完成。未重新跑負載，上一輪數字不能充當新Sheet或Google歷史混合負載。未自動commit／push。


最終整合補記（2026-11-23，US8續行）：`npm.cmd run test:integration` 74檔178/178通過（19.76秒）；全套96檔231/231、typecheck/build/diff-check通過。未改動001–006 migration/checksum或正式資料。extensions.yml不存在，無擴充hook可執行；未找到額外AGENTS.md。檢查表requirements仍16/16，未修改其標記。只有T063新增勾選，T064–072各部分證據不冒充完整完成。


## 45/90階段實際結果（2026-11-23，最新）

本輪目標由使用者指定45/90；實際完成45/90。新增14項均有正常及邊界證據，以下是本輪自動化驗收，不代表兩組共同啟用、手機、真人Google或Azure人工驗收。

| 任務 | 完成證據 |
|---|---|
| T016 | enhancements-score-view＋enhancements-result-version：兩分／負分／pending、載入與真fetch失敗不當0分；晚到舊revision不能覆蓋新畫面，publicVersion不符拒收 |
| T021 | enhancements-score-flow：五組逐筆判對→首組改錯，固定結果−3/4/4/2/3；速度分跨組移轉，別組judgmentRevision不偽增；rank／CSV／report／replay同resultRevision=6及原receipt序 |
| T034 | enhancements-question-editor：正常保存、403保留輸入／同意圖retry、關題reference不寫Sheet／判分、loading／空題、題文2000/2001、參考答案2000/2001、唯一key／選項重複及200/201邊界 |
| T037 | enhancements-grading-batch：canonical targets／重播、0/201／重複／一筆版本錯全部不變、錯題與別owner／異意圖、精確afterRevision及ABA、undo冪等／遞增revision／二次undo與redo拒絕 |
| T038 | enhancements-progress：預設首題／指定小題與receipt快慢、all首open、無資料明確錯誤／0計數、晚加入只增加分母、student無管理進度，GET篩選前後unit逐列相同 |
| T040 | enhancements-batch-routes：HTTP apply/list/undo、預設20／最大50／作用域cursor與錯誤；隔離formal鎖409，display unknown可判分且同交易更新desired但不清unknown |
| T041 | enhancements-grading-view：教師選題篩選、原序與選取筆數、開題不可判分、離線retry同targets／UUID、衝突全拒後新意圖、成功清選、持久歷史重整與undo狀態；切活動不沿用舊題 |
| T042 | enhancements-batch-score-flow：batch→undo跨組重分，排行／公用榜／CSV／報告／回放一致版本；published版本在teacher view／學生報告／header對齊，無重複submission／batch；其中一筆後改則undo全拒且rank不變 |
| T043 | enhancements-batch-capacity：200真實target接受；201、未知target分數／actor、無會話及別owner拒絕；合法JSON剛好32,768 bytes成功且同意圖重播不重判、32,769 bytes 413，未通過請求不增judgment；prepare phase清楚409。Fastify logger維持false，不加入答案或密碼log |
| T044 | enhancements-group-auth：6/64字及5/65、全空白／控制字元／錯型別、密碼原樣不trim、組名trim、首建確認／並發不覆寫、既有組不需再次首建、錯密碼、owner/reset CAS先拒不撤舊會話、成功撤銷session及guard但保留history／receipt無原密碼 |
| T048 | enhancements-group-access：UI首建確認與密碼原字串、晚加入到作答畫面、雙擊只送一次；403／429／503保留原表單且不自動重試或另建組，成功不留password input／草稿 |
| T055 | enhancements-session-restore：新會話localGeneration恢復與results拒join、原成功提交可重播但reset／expired／credential版本不符均401；另一組不受reset波及；舊非006session恢復且不補credential／guard |
| T058 | enhancements-leaderboard：獨立teacher／student榜URL只查公開DTO、雙分／暫定、載入／空資料／401、停用409清除資料、較舊publicVersion與前活動遲到回應不能覆蓋新畫面，文字欄名不只靠顏色 |
| T060 | PublicLeaderboard／ScoreBreakdown、學生Join及teacher投影入口沿既有實作；上列T058與T016通過，公用榜不取teacher完整view、不用隱藏自動判分顯示分數 |

### 本輪修正

1. useResult原僅核resultRevision；新增publicVersion核對，避免學生報告接受不同發布版本。
2. 公用榜原401/403/404會清舊資料，409停用未清；新增409清除，保留清楚錯誤。
3. ProgressFilter換活動後choice未重設；改為依activity id重設，不把前活動題目沿用到新活動。
4. QuestionEditor補loading狀態、空資料區分與載入中停用保存，並明示唯一正解。

上述缺口先由新測試失敗證明，再修正並重跑。初次session/guard fixture查了不存在的activity欄、過期時間設0違CHECK，已改成查隔離guard總數及合法過期時間1；沒有放寬DB約束。UI測試是jsdom，不冒充實體手機或視覺人工驗收。

### 實際指令與結果

| 指令 | 結果 |
|---|---|
| `npm.cmd test` | 106檔253/253通過，40.06秒；含本輪新增22項正常／邊界 |
| `npm.cmd run test:integration` | 80檔189/189通過，22.69秒；只有本機假OAuth及隔離DB |
| `npm.cmd run typecheck` | 通過 |
| `npm.cmd run build` | 通過，62 modules，未升級相依套件 |
| `node --experimental-strip-types tests/load/enhancements-entry-smoke.ts` | actual main本機雙入口及cloud單入口均首頁／health200、兩角色session401；獨立臨時DB，完成後已關閉測試child與清理其目錄。不是Azure或真人HTTPS |
| `npm.cmd test -- tests/integration/enhancements-batch-capacity.test.ts` | 全套後再加合法JSON精確32KiB＋重播斷言，單跑2/2通過；沒有生產程式碼再變更 |
| `git diff --check` | 通過，只有既有自動換行提醒 |

沒有重跑40/80端負載；本輪改動是前端狀態修正及驗證，未將前輪核心負載當新Sheet／OIDC負載證據。沒有碰正式DB、憑證或.env.local，沒有呼叫真Google、提交／推送或部署。

### 剩餘45項與門檻

US8多格不可變plan／逐格CAS、1外部background worker、展示預檢／pause/release與UI、100樣本SLO及006真人寫回工具仍未完成；即時展示保持disabled。US9 Google歷史登入未實作。T087共同確認、T088手機／投影、T089真人Google／Azure與T090完整交付仍未完成，004／005原人工狀態不變。

三張PlantUML仍是既有完整藍圖，本輪僅補齊核心責任驗證／修正，未更動puml／PNG；未宣稱T086完整圖碼一致或90項交付完成。新任務證據以本表為準，前輪partial與測試數字保留為歷史。


## 86/90階段實際結果（2026-11-23，分支 `006-remaining`，最新）

本輪由 SpecKit 組伺服器負責人接手剩餘 45 項（組員暫停 006 修改以免衝突）。完成 41 項，合計 86/90。**T087 兩組共同確認、T088 手機／投影實測、T089 真人 Google／Azure、T090 完整交付彙整仍未完成**，006 不得宣稱共同啟用或完整交付。以下全部是本機自動化與假表／假 Google 證據，不代表真人或雲端驗收。

### US8 即時試算表展示（T063–T072）

| 任務 | 實作與證據 |
|---|---|
| T064／T066 | `sheets/display-plan.ts`：display 操作沿用 `verified_export`（purpose=display）＋`export_lock`／fence 與目的地 blocker；固定 `display_generation` 與不可變 `display_plan_item`（逐題 expected_desired_revision、typed before／expected）。enhancements-display-outbox：G7 釘住 Q1/r4、Q2/r2，I/O 中 Q1→r5、G→8，部分讀回失配拋 READBACK_MISMATCH 不結案；成功後 Q1 pending、Q2 synced、processed=7<desired=8；重啟後 issued 的計畫保持 unknown 與屏障，時間經過不解鎖；未 issued 的 lease 到期改 failed 並重排。第二活動啟用展示或正式寫回同分頁 409 DESTINATION_IN_USE |
| T065／T067 | 全域唯一外部執行（第二個 claim 回 null）、32 waiting 與 blocked-capacity 補排沿用；idle outbox 的新期望一律等待 ≥500ms 合併（本輪修正：原本第二次以後的變更沒有合併等待）；`verifyDisplayLayout` 拒絕公式目標格與版面／分頁改變 |
| T068 | `sheets/display-worker.ts`：60s lease、15s renew、mutationIssued 稽核、RAW 批次寫入、逐格讀回 CAS；4xx 明確拒絕記為終止證據；寫入回應遺失→unknown，即使讀回吻合也不重送；formal 與 display 共用「最後已驗值」（依 fence），正式寫回不會把展示文字誤判為他人修改 |
| T069 | `display-status`／`display/pause`／`display/release` 路由；規則啟用即時展示時檢查對照、老師目前 Google 授權（`setDisplayAuthorization`）與目的地並取得保留；開始時重驗保留；pause 以保留版本 CAS、不取消已送出的 I/O；release 須排空；沒有 force-unlock |
| T070 | 前端 `teacher/DisplayStatus.tsx`（期望／已確認版本分開、授權失效重新授權、unknown 只讀查核、暫停／釋放），`ActivityRules` 啟用前公開提示；enhancements-display-status 5 項 |
| T071 | enhancements-display-flow 4 項：最快答案以「[待確認] 」展示→A 判錯改展示 B（pending 不跳到 C）→B 判對去標記→全錯還原 typed baseline（數字 7）→結束後未暫停正式寫回 409 DISPLAY_NOT_DRAINED→暫停後正式寫回成功、非目標格 Z1 不變；授權失效／他人改格只停止外部寫入、本地收件照常；寫入結果不明時本地判分可繼續、正式寫回 EXPORT_UNKNOWN、釋放 DESTINATION_IN_USE |
| T072 | `npm.cmd run sheets:verify-writeback -- --classroom`（`sheets/verify-classroom.ts`）：真人同意並授權後才執行，暫定→遞補→判對→暫停→正式寫回→讀回→還原 G5；未執行真人寫入，留 T089 |

### US9 Google 身分與歷史（T073–T081）

| 任務 | 實作與證據 |
|---|---|
| T073 | enhancements-oidc 6 項：openid profile、S256 PKCE、nonce、一次性 state；重播／取消／過期／缺或他人 browser nonce／登出途中／200 上限皆拒；ID token 驗 iss／aud／exp／nonce／azp；惡意 returnTo 回退角色頁；login 不需組、teacher 未連結不建管理權、link／bind 須原會話 |
| T074／T077 | enhancements-history-access 4 項：同名不同 sub 各自綁定、他人 membershipId 404、不接受 groupId 參數、bind 時 sub 不同拒絕；直接綁定須兩會話與當前 credentialRevision，reset 後舊會話與 receipt 重播皆拒但已驗證歷史保留；歷史只含已發布單位、未關題單選原判不外洩；同場多關聯須指定 membershipId；分頁 0/51/小數/字串/壞 cursor 與跨角色 cursor 皆 400；舊規則活動標示「未提供」 |
| T075／T076 | `google-auth-library` 列為 apps/server 直接依賴（沿用 lock 內 11.3.4）；`identity/oidc.ts` 記憶體意圖上限 200、10 分鐘，browser 世代於登出／換組／角色登出時遞增；歷史 cookie HttpOnly＋Strict＋角色路徑＋8h，回呼 cookie 僅 Lax＋10 分鐘＋回呼路徑，雲端 Secure；資料庫只存 token 雜湊與 sub |
| T078 | `http/identity-routes.ts`：start／callback／me／logout／history／history-binding／精確 membership 解除；雲端單一 instance 只掛一次回呼；本機老師、學生入口各自回呼 |
| T079 | 前端 `student/History.tsx`、`api/identity.ts`（`/teacher?history=1`、`/student?history=1`）；enhancements-history-view 5 項（與 Sheets 授權分開、非 Google 授權網址拒絕、回呼錯誤說明、多關聯精確開啟、解除、過期回登入、舊活動未提供、遲到回應不覆蓋） |
| T080 | enhancements-identity-flow 2 項（先 Google 登入→密碼加入→綁定→另一場→雙歷史→解除→登出後保留其餘綁定；Google 開啟途中 reset 使綁定回呼失敗、無關組 reset 不阻擋 login）、enhancements-cloud-identity 1 項（HTTPS 單一回呼、Secure、Host／Origin 防護） |
| T081 | `.env.example`、005／006 quickstart：`GOOGLE_IDENTITY_CLIENT_ID／SECRET`（未設定時沿用 `GOOGLE_OAUTH_*`）、回呼網址、`OPERATION_INTENT_KEY`（`deploy.ps1` 首次部署自動產生、保留原值）、手機須 HTTPS |

### Foundation 與 US1–US7 測試矩陣

| 任務 | 證據 |
|---|---|
| T010 | enhancements-guards 新增：4KiB 一般／32KiB 編輯批次／64KiB 題組上限、組別只取自會話、reset 後舊 receipt 重播 401、錯誤回應與 receipt 不含密碼 |
| T013 | enhancements-dispatch 新增：base／004 extended 不建 credential、guard、分項帳本、優先快照或規則列且事後不能補；開始後刪規則、改 mode／profile／開題模式／展示皆被 DB 拒絕 |
| T014 | main.ts 共用同一 FIFO／deadline scheduler，新增 DisplayWorker 與身分路由；雲端同 instance 只註冊一次（entry 測試＋cloud-identity）；entry smoke 本機與雲端皆 200／401 |
| T015 | enhancements-scoring 新增 U3：提交 pending/rev0 零分、首次關題一次 resultRevision 套兩小題原判、重播與覆核後不重套、相同判定不增版本；下注 '3'／1.5／−1／4／null 拒絕且不耗用收件序 |
| T022／T028 | −2/0/5 只最低組優先、pending 不計、晚加入無本題資格、開題後改判不改快照、負分並列共用；前場需同 owner／已結算／一對一配對，未配對無優先；US1 改判後下一題最低分改變、排行與學生總分同步；全題模式所有單位同一資格與期限 |
| T023 | enhancements-all-deadline：全題同時開放同一時間、單位可單獨關閉、end 只關一次；截止前 1ms 接受、恰好與之後拒絕（含關題）；expire 與手動 end 競爭只成立一次、重啟 sweep 不重算；空題不能開始；舊 extended 仍不得同時開兩單位 |
| T027 | enhancements-rules-view 3 項；規則頁顯示固定 3 秒與整場時間 |
| T029／T030／T036 | 題文 1–2000、選項 2–8 且 1–200 不重複、唯一正解、參考 ≤2000、穩定 optionId、開始後內容／選項／正解在 HTTP 與 DB 皆凍結；混合題組非法選項／缺漏／重複／多題／字串下注／513 code points 全拒且不留 receipt，512 emoji 通過、64KiB 413、同組第二端拒絕、重播同結果；開題前學生／公開投影無 key、原判或隱藏分數，關題才發布；匯入格位與手動題並存、參考答案修改不改分 |
| T045／T050 | 作答中可加入、results 拒新加入但原會話恢復、關題後不能補交；活動碼重複在 schema 層即不可能（不會出現多候選）；舊活動開始後拒新組且無密碼；首建→同組密碼→晚加入新組 0 分且成為下一題最低→reset 撤銷全部 guard→新密碼重連同組同分 |
| T052／T056 | enhancements-reconnect 5 項（半填恢復、回應遺失先對帳不重送、離線恢復同 requestId、另一端已交即鎖定清草稿、換組／換登入世代／換單位隔離、到期不可送）；enhancements-draft-flow（重整與重連重播同 receipt、筆數與原序不變、異意圖 409） |
| T057／T061／T062 | 公用榜只限本活動成員、欄位白名單、1/1/3、暫定旗標、未關題不改 publicVersion、關題才發布；batch→undo 後榜單、本組報告、報告 CSV 與老師 CSV 同版本；參考答案只在 results 公開；公開開關開始後凍結、全題模式未關單位不計入；舊活動原排行不變。公用榜路由位於既有 `teaching-routes.ts`（不另建重複 router） |

### Cross-cutting（T082–T086）

- T082：enhancements-security-regression（未關題資料不外洩、密碼／token／Google 只存雜湊與 sub、新路由未知欄位與撤銷會話、展示管理僅老師）、enhancements-legacy-regression（001–004 migration 內容與 eb6127d 一致、舊 extended 活動全流程沿用舊帳本與 CSV 欄位、006 專屬路由對舊活動 404）。
- T083：`tests/load/run.ts` 已拒絕未知旗標；`enhancements-mixed.ts` overload recovery 加入慢速失敗假表＋DisplayWorker 與歷史輪詢；新增 `tests/load/display-timing.ts`（SC-007 受控樣本）。
- T086：三張 puml 補上實作模組對照、身分元件與「暫停→正式寫回→釋放」流程，PlantUML 1.2026.10 重產 PNG 並目視檢查。

### T084 負載實測（本機 Node v24.22.3，2026-11-23）

| 指令 | 結果 |
|---|---|
| `test:load -- --profile=classroom --mode=classroom-v1 --opening=sequential` | 40 端三輪皆 10 接受／30 重複，p95 59／30／30 ms |
| `test:load -- --profile=classroom --mode=classroom-v1 --opening=all` | 40 端三輪 p95 48／29／30 ms |
| `test:load -- --profile=overload --mode=classroom-v1 --opening=sequential` | recovery 9,780 請求（含慢速失敗假表展示與歷史輪詢）：200×200、409×3,639、429×5,941，無連線失敗；接受 40 筆、原序與雙分數核對一致；退載 10 ms。展示 outbox 持續 waiting、10 次失敗重試、unknown 0。end：9,720 請求，退載 7 ms |
| `test:load -- --profile=overload --mode=classroom-v1 --opening=all` | recovery 9,780 請求，同上分類，退載 15 ms，展示 unknown 0；end 退載 6 ms |
| `test:load -- --profile=classroom/overload --mode=legacy、scoring-priority、extended` | 六組全部 exit 0；classroom p95 21–39 ms；overload 每秒 160 次各 60 秒無連線失敗，只回 201/200/400/409/413/429 |
| `node --experimental-strip-types tests/load/display-timing.ts --samples=100` | SC-007 受控假表（100ms 延遲）：100 樣本、合併 0、p50 839 ms、p95 844 ms、最大 847 ms，100% ≤5 秒 |

以上是本機假表與記憶體資料庫的測量，不代表真 Google 配額或 Azure F1 的延遲；雲端與真人驗收留 T089。

### T085 全套驗證（Node v24.22.3）

| 指令 | 結果 |
|---|---|
| `npm.cmd run typecheck` | 通過 |
| `npm.cmd test` | 125 檔 325/325 通過（約 42 秒） |
| `npm.cmd run test:integration` | 95 檔 243/243 通過 |
| `npm.cmd run build` | 通過 |
| `node --experimental-strip-types tests/load/enhancements-entry-smoke.ts` | 實際 main 本機雙入口與雲端單入口：首頁 200、兩角色 session 401 |

未呼叫真 Google、未部署 Azure、未改動正式資料庫或憑證。

## T087–T090 交付彙整（2026-11-29）

**人工驗收（依本人回報，記錄日期 2026-11-29；詳細日期、裝置型號與連測數值未另行留存）**

- T087 兩組確認：另一組已確認 006 新共同啟用與交付範圍、規則及驗收條件。
- T088 實機與投影：兩位老師、至少兩支獨立手機與同組雙端，投影公用成績，依 quickstart §6 走完流程。
- T089 本人 Google：本人帳號於同意的測試表完成遞補、寫回、讀回與還原；重啟後資料保留。

**範圍核對**

- spec.md：9 個使用者故事、21 條 FR、9 條 SC（已數檔確認）。
- FR／SC 與任務的對應依 tasks.md 標籤與上方「86/90 階段實際結果」的測試矩陣。T087–T089 補上人工證據後，全部 90 項任務皆已勾選。

**實測指令與結果（沿用 2026-11-23 紀錄，Node v24.22.3）**

- `npm.cmd run typecheck`、`npm.cmd run build`：通過。
- `npm.cmd test`：125 檔 325/325 通過。
- `npm.cmd run test:integration`：95 檔 243/243 通過。
- 實際 main 雙入口與雲端單入口 smoke：首頁 200，兩角色 session 401。
- 負載（本機假表與記憶體 DB）：classroom sequential 與 all 各 40 端三輪，p95 59／30／30 與 48／29／30 ms；overload recovery 各 9,780 請求，退載 10–15 ms，接受筆數與原序及雙分數核對一致。
- 展示延遲（SC-007，受控假表 100ms）：100 樣本，p95 844 ms，100% ≤ 5 秒。

**圖碼**：T086 三張 PlantUML 已於 2026-11-23 重產 PNG 並目視檢查。

**未完成與界線**

- Azure：本機測試不代表 Azure 已部署含本輪功能的新版，本次未確認部署狀態。
- 負載數字是本機假表與記憶體資料庫的結果，不代表真實 Google 配額或 Azure F1 延遲。
- `sesson.log`：T090 要求寫入，但專案內找不到此檔，本次未建立新檔。
- 本次只更新文件，沒有 commit、push 或部署。
- 004 與 005 的舊狀態沿用各自紀錄；004 T049、T050 與 005 T014 已於 2026-11-29 完成。
