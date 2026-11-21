# 006 驗收案例與執行紀錄

日期：2026-11-21。實作進行中；以下AC案例尚未整體執行，不能將基礎測試當各故事驗收。不可將預期結果當實測；既有004／005驗收不代勾。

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
