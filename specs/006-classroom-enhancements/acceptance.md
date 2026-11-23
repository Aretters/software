# 006 驗收案例與執行紀錄

日期：2026-11-23。目前45/90完成，最新結果見文末45/90階段紀錄；下列完整AC矩陣尚未全數執行，部分自動化通過不代替完整案例或人工驗收。不可將預期結果當實測；既有004／005驗收不代勾。

| 案例 | 正常／邊界操作 | 預期結果 | 實際結果 |
|---|---|---|---|
| AC-U1-01 | 同分頁Q1/r4、Q2/r2固定G7，成功寫入並全部讀回 | 各item版本值可追溯、兩題synced、processed=desired=7才idle，非目標格未動 | 未執行 |
| AC-U1-02 | G7 I/O中Q1→r5/G8；先返回G7，再查證G8；另做重啟、部分失配與unknown | G7只證明Q1/r4、Q2/r2，Q1保持pending；G8完成才最新同步。部分／不明不標成功或解屏障，重啟保存固定items，不重發可能送達的變更 | 未執行 |
| AC-U2-01 | 無group學生先Google login，查空歷史；密碼入組後group-bind；既有teacher-linked sub login | 個人登入不要求組會話、不給作答權；bind有證明才建關聯；teacher只恢復本人歷史，不發新管理權 | 未執行 |
| AC-U2-02 | link缺teacher、bind缺group／reset／切組／登出／過期／history sub不同；login遇無關組reset | 非法link/bind拒絕且消耗intent，無越權關聯；無關reset不阻login。所有purpose的browser nonce/state/世代失效必拒絕，不把Strict cookie缺席誤判登出 | 未執行 |
| AC-U3-01 | 混合題組提交，老師看原判預覽→首次關題→核對押注與4/2/1，再人工覆核 | 提交current pending/rev0且零分；close單選rev1、簡答pending；全套後重分，一命令resultRevision只加1、公開只新關題；原判不改 | 未執行 |
| AC-U3-02 | 20子題、一命令關多單位；close/end/expire競爭及成功重播；老師改為pending後重關 | 不部分結算，不重複入帳；無變更不增版本；不再套原判覆蓋人工結果；下一單位最低分快照取已結算狀態，all舊資格不變 | 未執行 |
| AC-I1-01 | teacher/student questions、history、previous-sources省略limit，再limit=50順序取頁 | 預設20、上限50、穩定cursor無重複漏頁，資料只屬授權作用域 | 未執行 |
| AC-I1-02 | limit=0/51/非整數與損毀／其他角色／其他活動cursor | 400清楚提示；不默默截斷、不回他人資料 | 未執行 |
| AC-U4-01 | 依quickstart §8，一老師一活動一分頁，假表每請求100ms、至少100穩定世代，涵蓋1格及多格 | desired commit至同版本全目標讀回CAS，含500ms合併，至少95%≤5秒；保留原始樣本及條件 | 未執行 |
| AC-U4-02 | 多活動排隊、32waiting、429、失聯／unknown及持續合併更新 | 分類記等待／coalesced／拒絕／恢復，不作正常5秒成功樣本；外部故障不堵有效收件，不盲重送，退載≤5秒另依負載基線量測 | 未執行 |

## 尚待完成的門檻

- [x] T001：記錄006共同確認的真實現況（記錄本身不代表已共同同意）。
- [ ] T087：兩組確認006新共同啟用與交付範圍、規則及驗收條件。
- [ ] T088：老師＋至少兩組獨立實體手機、投影與本機／HTTPS操作。
- [ ] T089：本人Google、測試副本讀寫還原、雲端持久化／重啟。
- [ ] T090：彙整實際測試指令、結果及未完成項目。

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
