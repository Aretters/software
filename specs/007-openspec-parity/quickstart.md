# Quickstart: 007新活動固定第2版驗收指南

日期：2026-11-25；憲章2.0.0。[規格](spec.md)、[模型](data-model.md)、[契約](contracts/http.md)、[任務](tasks.md)、[結果紀錄](acceptance.md)。

**狀態**：本輪只完成規劃與任務同步。下列新政策及新增測試檔／負載旗標尚待T031～047實作，不能把預期當實測，亦不以原T028的測試數代替本次通過。原T029線上真人及兩組共同確認保持未完成。

## 1. 前置條件與隔離

- Node24與專案既有依賴；需要安裝時在專案根目錄執行`npm.cmd ci`。此規劃階段不實際安裝或升級套件。
- 自動化使用隔離SQLite、舊政策seed及假Google；不讀正式DB或憑證，不登入真人帳號。課程owner／TA用隔離history／teacher會話種子證明，不放寬正式權限。
- 驗收舊資料先備份；準備舊版（含base）、004 extended、006第1版、原第2版各prepare／answer／results共12種活動。舊版seed在測試層，不用公開API建立1，不新增ALLOW_LEGACY_CREATE。
- 001～008 SQL／checksum不得改，007 DEFAULT1也保留。沒有遷移新版次或升版腳本。

## 2. 完成實作後的本機示範

```powershell
$env:DATABASE_PATH='./data/007-policy-demo.sqlite'
npm.cmd run setup:teaching
npm.cmd run dev
```

只指向測試DB；setup保留或產生.env.local金鑰而不顯示秘密。使用終端提供的老師／學生網址（本機預設4173／4174），停止服務按Ctrl+C。此三行是既有啟動指令，不表示尚未實作的新政策現在已可見。

1. 老師登入後建立活動：應只顯示第2版說明，沒有006勾選或舊版選項。填名稱直接建立，題組押注、多選、組密碼、前五名及聊天按既有第2版操作。
2. 從老師、課程及Demo各建逐題／全題，共6情境，確認都是2。課程需本人教師資格與owner；TA不應可建立。Demo沿相同老師UI，不是額外服務。
3. 開啟12種既有活動，核對原規則、答案、分數、原收件序、優先及結果；改版前prepare的第1版此時才開始，也不升為2。原已是2的活動不降版。
4. 留一份先前成功但回應丟失的pending建立操作：重試原payload與UUID，取得原活動而非再建一場。跨課程／普通活動重用UUID要拒絕，不能補掛課程。
5. 首次新要求省略版次應為2；明示1／base則清楚拒絕。原成功舊要求明示1／base的合法重播仍回原活動。不同內容、失效登入或撤銷教師資格都不能靠receipt取得活動。
6. 未選同步／未授權時，新建和重播皆不能讀寫Google；原未決寫入的blocker保持。真人寫回只用本人同意測試副本、本人登入與既有安全流程另驗，不因固定版次自動授權。

## 3. 預定自動化矩陣與結果欄

| 類別 | 正常／邊界 | 預期 | 本輪結果 |
|---|---|---|---|
| 新建6情境 | 三入口×兩開題模式；缺省／明示2 | 皆2，沒有勾選或舊選項 | 未執行 |
| 舊活動12情境 | 四政策家族×三階段，含prepare開始及原2 | 原政策與紀錄不升降版、不重算 | 未執行 |
| 原重播 | name-only／create-intent／classroom-create各格式，省略1／明示1／明示2 | 10次仍1場原活動；原版次不變 | 未執行 |
| scope | 普通↔課程、courseA↔B | 409，無補掛或假courseId | 未執行 |
| 錯誤 | 字串／null／未知欄位、4KiB邊界、名稱0/80/81、duration0/1/3600/3601 | 清楚400/413；合法邊界成功 | 未執行 |
| 授權／並發 | teacher／TA／撤銷、同ID同內容及異意圖 | 有效且有權才建立；同意圖至多1場 | 未執行 |
| 安全／草稿 | 原pending不改寫、storage損毀、零Google、舊blocker | 無自動改版／重建／外部副作用 | 未執行 |

## 4. 驗證指令（新測試檔完成後才執行）

```powershell
npm.cmd test -- tests/integration/new-activity-policy.test.ts tests/integration/new-activity-replay.test.ts tests/integration/new-activity-compatibility.test.ts tests/integration/new-activity-flow.test.ts apps/web/src/new-activity-policy.test.tsx
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:integration
node --experimental-strip-types tests/load/enhancements-entry-smoke.ts
git diff --check
```

記Node／依賴版本、每次真實檔數與通過／失敗、修正及重跑，失敗不刪測試或關strict。煙霧須隔離DB、結束後關測試child；cloud本機組裝不是Azure。模擬Google成功不是本人授權驗收。

## 5. 版次與負載（待新增旗標支援）

T040規劃讓`test:load`的classroom-v1模式支援`--rules-edition=1|2`，其他mode使用時拒絕；省略仍是歷史1 fixture。edition2設定必須用共用公開新建立政策，不是改SQL DEFAULT。以下是**待實作**語法，現在不宣稱可跑：

```powershell
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=sequential
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=sequential
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all
```

保留legacy／scoring-priority／extended及edition1原基線，edition2另列。40端三輪p95≤2秒；80端160次/秒，recovery/end各60秒，退載≤5秒且status0為0，核對已接受資料不失／錯序／重算。若未跑則保持未驗，不能把1版結果改標2。

## 6. 規劃與人工門檻

本輪文件結構、引用與圖表產物檢查僅代表設計完成。T031～047都未勾，原T029及其他共同／手機／投影／本人Google／Azure未完成項不代勾。沒有自動commit、push、合併PR或部署；新增結果填acceptance.md後再評估交付。

## 補充驗收：U1／I1及使用者題組規則

1. 原course最小name/requestId HTTP body，按舊wrapper的2版digest重送10次；一般舊省略1另測，原課程與receipt不改。
2. 刪除前回原ID；永久刪除後無重播保證，同UUID直接API缺省／2按新建立回新2 ID、明示舊版拒絕。UI得知已刪／404應停重試並提示，明確新建才換UUID；不假稱能恢復已刪活動。
3. 題組兩子題共下注3：全對只加3（另計速度），一錯含另一待判只扣3、多錯也扣3、全pending0；缺題／不同下注整份拒絕。所有正式輸出同一得主，待確認可無正式得主。
4. 用新建立政策建立逐題活動，準備A/B/C已公布總分-2/-2/0，另設未公布判分使內部分數不同：開下一題應A/B先答三秒。核public_version；2999ms非優先拒絕、3000ms可答；開題後改判、晚加入不改名單。首題全0皆可答。
5. 關保底立即全組可答，開始後改設定拒絕。全題前場配對及歷史1版不變。上述新案例RU-01～06目前未執行。

T045完成後追加指令（目前新檔尚未實作）：

```powershell
npm.cmd test -- tests/integration/parity-published-priority.test.ts tests/integration/parity-unit-scoring.test.ts tests/integration/parity-question-types.test.ts
```

T040負載必須分版建立、分版payload與oracle：第2版完整同wager、head-only與單一正式得主，第1版保留原逐小題資料。沿第5節40端／80端門檻執行後記真實結果，不能只改建立edition或輸出標籤。

## GitHub版本驗證（唯讀比對）

在專案根目錄執行：

```powershell
git status --short
git branch --show-current
git remote -v
git ls-remote origin refs/heads/main
git rev-parse HEAD
git rev-parse origin/main
```

ls-remote是此刻遠端main；HEAD是本機提交；origin/main只是上次取得的快照。HEAD與遠端hash相同代表已提交內容最新，不表示尚未提交的工作目錄也完全等同GitHub。若需更新追蹤快照再算差距：

```powershell
git fetch origin
git rev-list --left-right --count HEAD...origin/main
```

輸出0 0表示與main提交相同；右數大於0表示本機落後。尚有未提交修改時先保留修改，不能直接reset或強制覆蓋；本輪不自動pull、commit或push。

## U3驗收與I2順序（2026-11-26）

依T031～034 → T035～040 → T045 → T046 → T047 → T041～043 → T044執行；T040準備oracle，T047接競爭，T043跑負載，T044最後收尾。

1. 兩組A/B已公布分數0/1，另有未公布分數使原總分A=5、B=1。歷史2尚未開題時應沿原算法選B；新來源2應依公布分數選A。各以prepare開始及answer開下一單位測，舊快照不得變。
2. 歷史2用舊classroom-create或缺標記fixture；新2須經共用建立服務產生activity-create-v2與create_operation精確關聯，不手動改正式來源。重播歷史建立仍舊來源、原2不升降。
3. 已開單位重整／改判／重啟只讀原快照；不重新分派或延長三秒。全題previous與關保底none保持。
4. 新kind但關聯或回應損毀，開題409 POLICY_ORIGIN_INVALID且無部分寫入；客戶端傳creationPolicyOrigin應400。無新標記沿歷史，不追填。
5. T045測試完成後執行既有優先測試命令，再依第4/5節全回歸與分來源負載。所有新增案例目前未執行；不以文件檢查代替T029、共同或真人驗收。

## 2026-11-26 實作後操作與驗證

新建固定第2版與建立來源分派已實作，原規劃段落中的「尚待實作」為修訂歷史；實際完成度見tasks.md末節與acceptance.md末節。新測試與負載旗標現在可用。

```powershell
npm.cmd run dev
```

使用終端列出的老師／學生網址；建立頁已無006勾選。老師建立新活動為第2版；舊活動照原政策，包含歷史2尚未開題。停止服務按Ctrl+C。本輪沒有啟動留給使用者的常駐服務，未修改正式環境或資料庫。

負載可用既有第5節指令。`--rules-edition=1`為隔離歷史seed；`--rules-edition=2`預設新來源，另用`--creation-origin=historical`測歷史2。正式API沒有這些測試旗標。不同負載程序需分開埠；可用`$env:LOAD_TEACHER_PORT='4211'`指定1024～65534的老師埠，學生埠為下一號，結束後`Remove-Item Env:LOAD_TEACHER_PORT`。這只是隔離測試服務，不是部署設定。

```powershell
npm.cmd test
npm.cmd run test:integration
npm.cmd run typecheck
npm.cmd run build
node --experimental-strip-types tests/load/enhancements-entry-smoke.ts
```

所有真人Google、手機、投影、兩組共同及Azure部署驗收仍需實際完成，不由自動測試代替。
