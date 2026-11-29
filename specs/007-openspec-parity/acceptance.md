# 007 驗收紀錄（第一階段）

比較依據：〈課堂搶答系統功能比較〉（Jiruiii/software_project 9a9f6f7 對 Aretters/software 5e1a333）。使用者 2026-11-25 指示「照另一組的功能做、保留我們有而對方沒有的功能」，並補充「介面不用完整照樣，確保功能相同即可」。因此黑板主題、音效與動畫不在範圍內。

## 功能對照

| 比較文件項目 | 本規格實作 | 證據 |
|---|---|---|
| 題組押注：整組一筆、全對加、任一錯扣 | 第 2 版整單位計分 | parity-unit-scoring（−3 分例子、改判、待確認） |
| 題組得主與搶答分：整組一個得主、全對前三組 4／2／1 | 單位得主套用所有小題 | parity-unit-scoring |
| 題型：多選 | multiple-choice，集合完全相同才對 | parity-question-types、parity-view |
| 逐題保底可取消 | priority_enabled | parity-question-types |
| 全題跨場保底自動配對 | previous_auto_match，依組名配對 | parity-question-types |
| 逐題每題重新計時 | 單位截止與 expire-unit | parity-classroom-tools（含競爭）、本機實測 |
| 本場前五名 | top-five | parity-classroom-tools、本機實測 |
| 學生聊天頻道，結束清除 | activity_chat_message | parity-classroom-tools、本機實測 |
| Sheets 關題後自動寫回、老師答案覆寫 | sync_after_close、sheet_use_reference | parity-classroom-tools |
| 刪除活動 | activity-delete（US10 起：確認視窗，confirmed: true） | parity-classroom-tools、parity-view、本機實測 |
| 押注可逐題關閉 | wager_enabled | parity-question-types、parity-view |
| 開題後秒數 | progress 的 elapsedMs | 本機實測（18.965 秒） |
| 關題後公布參考答案 | 第 2 版學生題目清單 | parity-classroom-tools |
| 帳號、課程、助教、課程排行 | 第二階段（規格 008） | 尚未實作 |

保留（對方沒有）：作答中即時展示、組密碼、Google 歷史、可重新整理後復原的批次批改、倍速回放、網頁手動建立題組、全題模式單獨關題、恢復待判定。第 1 版活動行為不變，既有測試全數通過。

## 實際命令（Node v24.22.3，2026-11-25）

| 命令 | 結果 |
|---|---|
| `npm run typecheck` | 通過 |
| `node node_modules/vitest/vitest.mjs run` | 129 個檔、344 項通過 |
| `npm run build` | 通過 |
| PlantUML 1.2026.10 轉 `diagrams/openspec-parity-*.puml` | 三張 PNG 產生並目視檢查 |

## 本機實機檢查（127.0.0.1:4183／4184）

1. 老師建立第 2 版活動，題目為題組 1（1）多選、1（2）簡答，另有第 2 題；設定每題 90 秒。準備頁可見保底開關、試算表同步方式與逐題押注設定。
2. 學生加入後，畫面有「本題剩餘」倒數、多選勾選框、單一「本題組下注」、前五名與聊天頻道。送出題組、在頻道發言皆成功。
3. 老師進度表顯示「開題後秒數」。倒數到期後，伺服器排程自動關閉第 1 題；多選自動判對，簡答判對後該組得押注 2＋搶答 4＝6 分，兩個小題的得主相同。
4. 結束活動後，按「刪除活動」，在確認視窗按「確認刪除」，永久刪除成功（US10 前為輸入活動名稱）。

## 未完成

- T029 人工驗收：線上 1 位老師＋2 組不同裝置走完第 2 版流程（需真人）。
- 兩組共同確認：本規格依比較文件對齊 OpenSpec 組，仍需兩組確認後才能標示為共同交付。

## 2026-11-25 跟進：題組判錯時的試算表遞補（OpenSpec 組 f336010）

OpenSpec 組將題組寫回改為「整份提交遞補」：任一小題被判錯就排除該組整份提交，所有小題一起換成下一份沒有判錯小題的提交；沒有合格提交時整組還原；撤銷時依原收件順序重選。本系統第 2 版 `display-outbox.ts` 同步改為以題組為單位選候選（第 1 版仍逐小題）。

| 證據 | 結果 |
|---|---|
| `parity-classroom-tools.test.ts`「question group Sheets sync follows whole submissions…」 | 甲組 1（1）判錯 → 兩格都改乙組；乙組 1（2）批次判錯 → 兩格還原；撤銷批次 → 兩格回到乙組；甲組改判正確 → 兩格回到甲組 |
| 全套 | 129 個檔、345 項通過；typecheck 通過 |


## 憲章2.0.0建立政策：規劃與新增驗收（2026-11-25）

此段為新增政策的驗收計畫，不覆寫上列既有功能通過紀錄。原T003/T028只代表原階段；T029線上真人及兩組共同確認仍未完成。本輪plan不執行應用程式測試或寫入Google，亦不聲稱移除checkbox或完成新政策。

| 新案例 | 操作／範圍 | 預期 | 本輪實際 |
|---|---|---|---|
| NP-01 | 老師／課程／Demo各逐題及全題6種新建 | 都固定2、清楚說明且無006勾選／舊選項 | 未執行 |
| NP-02 | 首次省略／明示2、明示1／base、未知／字串／null版次 | 省略與2成功；合法舊版首次新建明確400、型別錯400，零孤立活動 | 未執行 |
| NP-03 | 四政策家族×prepare/answer/results共12舊活動，含原2 | 按保存政策，不升降版、逐列保留原紀錄 | 未執行 |
| NP-04 | 舊prepare改版後開始 | 原規則計分、時間／優先及結果不被新預設重算 | 未執行 |
| NP-05 | 原name-only／create-intent／classroom-create各格式及省略1／明示1／明示2，重送10次 | 只取原活動、原版次、原意圖，不套當前預設重算舊hash | 未執行 |
| NP-06 | 相同識別改名稱／timer／profile／edition，及無法證明的歷史欄位 | 409且原資料不變，無法核對時不只比名稱放行 | 未執行 |
| NP-07 | 普通↔課程、courseA↔B重用識別 | scope衝突拒絕，不補掛／轉掛／回假courseId | 未執行 |
| NP-08 | teacher／TA、撤銷session／grant／owner、同內容及異意圖並發 | writer重驗權，非法者拒絕；同意圖至多1場 | 未執行 |
| NP-09 | 舊pending草稿、損毀／拒絕storage、換teacher | 保留原payload/UUID，錯誤不自動補2或重建，無秘密存草稿 | 未執行 |
| NP-10 | 1/80/81字名稱、1/3600/3601/null時間、4096/4097bytes、未知欄位及FIFO滿 | 正常邊界成功，非法清楚拒絕，全回滾且無外部等待 | 未執行 |
| NP-11 | 新建／重播均未選同步或未授權；原unknown/blocker存在 | Google read/write/clear為0，舊屏障不動；新版功能可用不構成授權 | 未執行 |
| NP-12 | 新舊mode/edition負載、actual main雙入口/cloud及圖碼核對 | 依quickstart記真實指令／edition／數量，未跑不代稱，真人另驗 | 未執行 |

規劃已識別的程式差異：Prepare有checkbox、普通HTTP可走舊helper、核心缺省1；course雖傳2但重播可能補掛課程。已在research與T031～044安排處理，並不宣稱已修正。001～008已發布且註冊的SQL（不假設每號都有SQL）及007 DEFAULT1保持，不需要新migration。

本輪文件／圖表檢查結果在本節末補記；不改其他人工驗收狀態，不提交／推送／合併／部署。


### 本輪規劃產物檢查結果

- setup-plan.ps1 -Json成功解析既有007且跳過覆寫已存在plan；實際Git分支仍main，沒有建立／切換分支。
- 本機唯讀入口與receipt研究完成，Decision／Rationale／Alternatives已整理research.md；原digest、課程scope與缺省1陷阱已具體安排，不保留未解技術選項。
- plan、research、data-model、contracts/http、quickstart、追加tasks及本節連結檢查通過；新增NP-01～12全部未執行。
- 與HEAD逐列比對：原30個task內容及標記完全保留；新增T031～044全部未勾。總44、原已完成29、未完成15（新14＋T029）；既有acceptance全文前綴保持。
- CLI：`& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar test-results/tools/plantuml.jar -charset UTF-8 'diagrams/openspec-parity-*.puml'`，退出碼0。三張PNG檔頭／尺寸通過且逐張檢視，scope與原receipt責任和本次設計一致；不是最終程式圖碼驗收。
- `git diff --check`通過；未修改apps、tests或任何SQL。未重跑typecheck/build/功能測試／負載／真人Google，因本輪僅規劃；沒有以歷史通過數字代替。
- extensions.yml不存在，無before/after_plan hook。規格品質清單16/16原標記不變；未修改憲章原有修訂或其他人工驗收、未寫session log、未提交推送／合併部署。

## 本輪分析修訂驗收（未執行）

| 案例 | 預期 | 實際 |
|---|---|---|
| NP-13 U1 | 舊course最小name/requestId連續10次仍原2／原course；standalone省略仍原1，原digest不改 | 未執行 |
| NP-14 I1刪除前 | 尚存活動＋成功紀錄同意圖回原ID；不同scope拒絕 | 未執行 |
| NP-15 I1刪除後 | 同UUID直接API缺省／2是新ID第2版，非復原；明示1拒絕；UI已知刪除／404不自動重送、明確新建才換UUID | 未執行 |
| NP-16 U2 | 2版完整共同wager負載，head-only及單一得主oracle；1版逐小題原基線分開 | 未執行 |
| NP-17 D1 | FR-017一般舊流程回歸，FR-020唯一版本保留定義，引用一致 | 文件檢查待記錄；非功能驗收 |
| NP-18 安全 | 所有修訂不新增Google存取，不改原SQL／舊政策 | 未執行 |
| RU-01 整組交卷 | 缺題／不同下注整份拒絕且零部分資料；UI一個下注 | 未執行 |
| RU-02 整組計分 | 全對+w一次、任錯-w一次（含另題pending）、全pending0、0下注、多錯不重扣、head-only | 未執行 |
| RU-03 整組得主 | 至多一個正式得主，較早pending待確認；改判整組遞補，速度前三4/2/1仍獨立 | 未執行 |
| RU-04 公布最低 | 新建立政策來源活動以本場publishedScores／public_version挑所有最低，首題全0、負分、未公布判分不計、關榜不改資料源 | 未執行 |
| RU-05 三秒快照 | 非優先2999ms拒絕、3000ms可答且受截止限制；晚加入／之後改判不回算 | 未執行 |
| RU-06 開關及相容 | 準備中關保底立即全組答；開始後拒改；舊版與全題前場規則保留 | 未執行 |

本輪只同步設計與任務；原29項完成標記保留，共47項／未完成18；T029及兩組共同、手機、真人Google、投影與雲端人工驗收均不代勾。未修改應用程式或測試實作。

### 本輪實際文件驗證結果

- `setup-plan.ps1 -Json`：成功定位007、保留既有plan；實際Git分支main，feature識別007-openspec-parity，未切分支。
- 舊入口與計分／公布查詢唯讀研究完成；研究覆核已納入research R8～10，未新增依賴或migration。
- PlantUML CLI（JDK23／test-results/tools/plantuml.jar、UTF-8）：初次發現時序圖獨立note語法不支援，改為note over後重跑退出碼0；三張PNG已逐張檢視，無錯誤圖。產物classes 1552×1415、components 1660×1160、sequence 1336×1911。
- 文件檢查：47個唯一task、29原完成／18未完成；與HEAD逐行確認原30項任務內容與勾選保留。所有新增任務與T029未勾；相對Markdown連結全部存在；三PNG檔頭有效。
- `git diff --check`：通過（僅Git換行提示）；`git diff --name-only -- apps tests`空白，應用與測試原始碼未變。NP-17重複條文文件核對通過，其餘新增功能案例仍未執行。
- `git ls-remote origin refs/heads/main`：初次受限網路DNS失敗，獲准連線後成功；遠端main、HEAD、既有origin/main皆為623a66e9e2e58daa5b40318d199818728165afb6。檢查當時提交已最新，但工作目錄另有未提交文件，不宣稱與遠端逐檔相同。未pull／fetch、提交、推送或部署。
- 前後檢查extensions.yml均不存在，無before_plan／after_plan hooks。未跑typecheck／build／Vitest／負載／真人Google，因本輪為規劃；T029、兩組共同與原人工驗收均保留。

## U3／I2新增驗收（2026-11-26，功能均未執行）

| 案例 | 預期 | 實際 |
|---|---|---|
| NP-19 歷史2尚未開題 | prepare開始及answer開下一單位，原全部score state及result_revision決定最低；已公布/內部最低不同時仍選原算法那組 | 未執行 |
| NP-20 新來源2 | 同資料改由公開建立的新2使用publishedScores及public_version；三入口一致、關保底與全題前場不變 | 未執行 |
| NP-21 快照與重播 | 已開快照逐欄不變；歷史建立重播不改kind、不補來源或升降版；缺新標記沿歷史 | 未執行 |
| NP-22 來源邊界 | 新kind關聯/原回應損毀409 POLICY_ORIGIN_INVALID零副作用；body偽造來源400；新證據只由首次原子交易產生 | 未執行 |
| NP-23 I2依賴 | T031～034→T035～040→T045→T046→T047→T041～043→T044；負載準備/競爭/實跑分工明確 | 文件核對待記錄，非功能通過 |

本次不改原完成標記：47項／29原完成／18未完成，T029與共同及其他人工驗收維持未完成。原RU-04的公布最低規則只適用新建立來源2；歷史2由NP-19/21驗收。

### U3／I2本輪文件驗證結果（2026-11-26）

- setup-plan.ps1 -Json成功，定位既有007；實際分支main，未切分支或覆寫既有plan。前後extensions.yml均不存在，無before/after_plan hook。
- 來源設計研究已補R11/R12；核對006實體欄位score_basis_version及公開榜單不含groupId，已同步模型、計畫、契約與任務。沒有更動憲章、應用程式、測試或SQL。
- PlantUML CLI：JDK23、test-results/tools/plantuml.jar、UTF-8、diagrams/openspec-parity-*.puml，退出碼0；三圖PNG重產並檢視，顯示舊2與新來源2分派、原快照保留及統一任務順序。
- 文件檢查通過：47個唯一任務、29原完成、18未完成；原30項任務逐行及勾選保留；相對文件連結有效；三PNG有效；NP-23任務順序文件核對通過。
- git diff --check通過（僅換行提示）；git diff --name-only -- apps tests為空。未跑Vitest、typecheck、build或負載；NP-19～22及功能／人工案例仍未執行，不以文件檢查冒充功能通過。T029與共同確認不代勾。

## 2026-11-26 007實作與自動驗證結果

**目前狀態：46/47完成。** T031～047本機實作與對應自動驗證已完成；T029及兩組共同確認仍未完成。以上規劃時「未執行」欄位為歷史快照，本節為目前證據，不能視為人工驗收通過。環境Node v24.22.3；未修改已發布SQL、憲章、正式DB、.env.local或憑證。未提交、推送、合併PR或部署Azure。

### 已完成的行為

- 共用create-policy與writer：新活動固定classroom-v1／edition2；所有普通、課程與Demo入口一致，普通201/200、課程200；舊格式先核receipt，再套首次建立政策。原子保存規則／課程／成功操作，跨scope拒絕，教師資格及現行owner重驗，沒有建立導致Google I/O。
- teacher Prepare移除006勾選，清楚標第2版；新要求固定2。歷史pending保留原欄位／UUID；舊版首次要求被拒後，須明確按新操作才換UUID。課程頁保存以帳號／course隔離的最小建立草稿，失敗重試共用UUID，成功才清除。
- creationPolicyOrigin精確連create_operation與新kind／原2回應，核owner；歷史第2版尚未開題仍取原score state／result_revision，新來源2才取內部已公布分數與public_version；已有快照不重算，來源損毀開題拒絕。實體欄位score_basis_version正確；公開榜單仍不含內部groupId。
- 整題組完整原子送出、共用下注、全對加一次／任錯扣一次、head-only及單一正式得主沿既有007實作，新增回歸通過。負載payload與oracle依版次分開，並區分historical2／新來源2。
- 歷史base／extended／1版fixture改為測試層明確seed，沒有開正式API測試旁路；舊計分、Google隔離與本機／cloud組裝回歸保留。D2重複owner文字已清理。

### 實際命令與結果

| 命令 | 結果 |
|---|---|
| `npm.cmd test -- --reporter=json --outputFile=test-results/007-verified-tests.json` | 137檔、364項通過，0失敗 |
| `npm.cmd run test:integration -- --reporter=json --outputFile=test-results/007-integration.json` | 104檔、274項通過，0失敗；包含最後後端修改 |
| `npm.cmd test -- tests/integration/course-accounts.test.ts` | 4項通過；其後補充的兩種課程模式核對也通過 |
| `npm.cmd test -- apps/web/src/new-activity-policy.test.tsx` | 2項通過，包含後續補強的舊UUID重試與明確新操作 |
| `npm.cmd test -- apps/web/src/courses-view.test.tsx` | 3項通過；課程UI修改後回歸 |
| `npm.cmd run typecheck` | 通過 |
| `npm.cmd run build` | 通過（70 modules，Vite6.4.6）；最終課程UI也已建置 |
| `node --experimental-strip-types tests/load/enhancements-entry-smoke.ts` | actual main本機與cloud隔離組裝各頁面200、teacher/student session401；暫存DB及子程序已清理，非Azure驗收 |
| `git diff --check` | 通過（Git僅提示LF/CRLF轉換） |
| PlantUML CLI，JDK23／test-results/tools/plantuml.jar、UTF-8、`diagrams/openspec-parity-*.puml` | 退出碼0，三PNG重產且視覺核對；與實作責任相符 |

完整測試通過後，後續只補強已存在案例及局部驗證；最後後端由整合全套與course測試驗證，最後前端由UI測試、typecheck/build驗證，未把未重跑的完整測試稱為重跑結果。

### 驗收對應

- NP-01～04：new-activity-policy／compatibility／flow、UI測試與course-accounts；12種舊政策×階段seed逐列保留，三入口中Demo共用Prepare（不是獨立HTTP路由）。本輪未做真人瀏覽器跨裝置流程。
- NP-05～10、13～15、19～22：原classroom省略1／明示1／2、JSON intent、name-only原10次重播、不可驗／損毀／異意圖、課程最小body原wrapper2、跨課程及普通scope、撤銷grant、佇列滿503、4096/4097bytes、80/81字與timer邊界均有自動證據。永久刪除後相同UUID直接API按新建立回新2 ID，不是復原。
- NP-11／18：建立路徑不含Google read/write/clear；沿原fake Sheets、安全寫回及OAuth隔離回歸，未改安全鎖與unknown保護，沒有真人Google存取。
- NP-12／16：下列新舊負載矩陣；NP-17與23為文件／順序核對通過。
- RU-01～03：new-activity-flow與parity-unit-scoring，題組缺題／不同wager全拒，雙錯只扣3、另一全對組押1+速4=5，單一整組得主、改判與舊版分開計分；正常與邊界通過。
- RU-04～06：parity-published-priority、parity-question-types與既有priority測試，驗新舊2資料來源、未公布分數排除、版本快照、重算防護、關閉保底、三秒邊界與全題前場；真人體感與多裝置仍未驗。

### 負載命令與結果

第2版新來源逐題／全題各執行：

```powershell
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=sequential
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=sequential
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all
```

- 新2逐題40端三輪p95為85/102/63ms；全題88/43/42ms，皆低於2秒。每輪10組首次提交成功、同組其餘30次明確409，不是遺失答案。
- 新2逐題80端160/s、recovery/end各60s：恢復35/21ms；全題36/13ms。每場40個有效小題答案，原序連續且完整題組共同下注；整單位計分與ledger核對通過，沒有0（斷線）或500。
- 歷史legacy、scoring-priority、extended的40端三輪與80端兩輪各60s皆通過；edition1與historical2也各跑sequential/all、40端三輪與80端兩輪。所有退出碼0、恢復≤5秒，接受筆數／原序／分數oracle通過。80端歷史矩陣用LOAD_TEACHER_PORT=4211/4213/4215/4217/4219/4221/4223各自隔離並行執行。
- 歷史命令：`npm.cmd run test:load -- --profile=classroom|overload --mode=legacy|scoring-priority|extended`（每次選一個實際值）；classroom-v1用`--rules-edition=1 --opening=sequential|all`，歷史2用`--rules-edition=2 --creation-origin=historical --opening=sequential|all`。詳細真實輸出位於本機test-results/007-load-*.txt（忽略於Git，不含正式憑證）。400/409/413/429是腳本刻意混入的無效、重複、超量輸入之明確拒絕，不算無回應或崩潰。

### 過程中發現與修正

先跑新增建立與UI測試，分別抓到舊預設及checkbox缺口後才修正。第一次全套有歷史fixture誤走新API的失敗，改明確歷史seed保留舊分數斷言；原OAuth測試在受限執行環境回呼失敗，允許隔離loopback後完整通過，未放寬正式授權。

第一次新版逐題80端腳本誤把「第二單位開題後倒數」當作「活動開始起算」；改為首單位24秒手動關閉、第二單位30秒倒數於約54秒到期後重跑通過，未修改正式計時行為。另一次舊基線與新版負載同占4193導致EADDRINUSE，先等新版結束、再以隔離埠重跑全部通過；這是測試排程問題，沒有終止使用者服務。一次Node負載輸出含極小負數計時器警告，該次測試仍退出0且全部斷言通過。

### 最終圖碼核對與人工保留

create-policy／worker／普通及課程路由對應建立與重播組件；creationPolicyOrigin與priority-snapshot對應來源分派、score_basis_version及既有快照；published-score-rows只供內部資格，teaching-snapshot保留公開白名單；題組／倒數／結果與Sheets同步沿原版次及安全邊界。三圖與責任分派核對完成，無新SQL或外部權限。

T029線上1位老師＋2組不同裝置、兩組共同確認、真人Google往返、實體手機、投影與Azure部署後驗收仍未完成，不以本次fake Sheets、cloud組裝、負載或文件檢查代替。所有測試服務已結束；目前專案可用npm.cmd run dev在本機啟動。

## 2026-11-26 第二次對照（US9，憲章 2.1.0）

| 項目 | 證據（`tests/integration/parity-review.test.ts` 等） |
|---|---|
| F-12 學生結果 | 四題分別為得主＋答案、無組答對、待批改、無人作答；結束前學生看不到 |
| 結束後完整排行 | 未開公開成績，結束後學生仍可取得完整排行；第 1 版維持需開啟 |
| 預設全題、逐題開始即開第一題 | 新活動規則為 all／none；逐題活動開始後第 1 題 open、可立即作答 |
| 前場來源 | 前場有待批仍可選；規則保存後才判分，開始時配對總分取當下（3 與 7），只有乙取得優先 |
| 快速建題 | 1～3 題中已存在的第 2 題不變、新建 2 題；超過 100 拒絕；空白題文可建立 |
| 匯入 | 「答案」表頭、{{Q:1}}／{{Q:2.1}}／{{Q:2（1）}}、重複／不完整／混用錯誤、預覽不比對題數 |
| 允許清單 | 未設定時可讀取任一授權可開的表，有設定時仍拒絕清單外 |
| 速度分暫定 | `parity-unit-scoring.test.ts`：甲待批時乙 6 分，甲判對後甲 5、乙 4 |
| 聊天 500 字 | `parity-classroom-tools.test.ts`：501 字拒絕 |
| 全套 | 138 個測試檔、371 項通過；typecheck、build 通過 |

既有測試調整（依新預設，不是放寬檢查）：`course-accounts`（課程活動預設全題，改以結束活動進入結果）、`new-activity-flow`（逐題開始即開第一題）、`parity-published-priority`（測逐題保底前先切換為逐題）、`parity-unit-scoring`（速度分暫定）。

## 2026-11-26 第三次對照（US10）

| 項目 | 證據 |
|---|---|
| 刪除確認視窗 | `parity-view.test.tsx`：視窗、預設焦點取消、取消與 Escape 不送出、確認送出 `confirmed: true`；`courses-view.test.tsx`：刪除課程同樣流程；`parity-classroom-tools`／`course-accounts`：`confirmed:false` 回 CONFIRM_REQUIRED |
| 題數上限 100 | `enhancements-questions.test.ts`：第 101 題回 QUESTION_LIMIT；遷移 010 觸發器 |
| 批次上限 1000 | `enhancements-batch-capacity.test.ts`：1000 筆成功、1001 筆拒絕、128 KiB 邊界 |
| 教學帳號看不到課程排行 | `course-accounts.test.ts`：他課助教、管理員加入小組後 `leaderboard:null`，一般學生仍看到；`courses-view.test.tsx` 顯示說明 |

## 2026-11-26 學習單寫回比照 OpenSpec 組（US11，憲章 2.2.0）

| 項目 | 證據 |
|---|---|
| 一律關題後寫回 | `sheets-service-account.test.ts`：規則送 liveSheetEnabled／syncAfterClose 被忽略；開始後自動為 1／1；開放中題目不寫入，關題後「甲答（甲）」，未關題不動 |
| 不另行手動寫回 | 同檔：結束後 `/export` 回 409 `AUTO_SYNC` |
| 分頁互斥 | `enhancements-display-flow.test.ts`：分頁已被保留時，第 2 版活動開始回 409 `DESTINATION_IN_USE`；釋放後可開始且自動寫回 |
| 服務帳戶 | 同檔：JSON／base64 金鑰、JWT 以金鑰簽章並帶 spreadsheets 與 drive.metadata.readonly、權杖快取與到期前更新、失敗訊息 |
| 分享規則 | 同檔：連結編輯通過、僅檢視拒絕、課程標記相符通過、不符或獨立活動含標記拒絕、無法開啟時提示分享給服務帳戶 |
| 前端 | `enhancements-rules-view.test.tsx`：第 2 版無同步選單、顯示說明、不送 syncAfterClose |
| 已完成（依本人回報，2026-11-29） | 真實 Google 服務帳戶、Drive API 與 Azure 設定已完成；真實副本關題寫回、改判、登出與重啟後寫回已由本人測試（T067） |

## T029 與 T067 人工驗收完成紀錄（2026-11-29）

依本人回報，記錄日期 2026-11-29；詳細日期、裝置型號與測試表資料未另行留存。Azure 的設定值未讀取，只記錄「已設定」。

- **T029 線上 1 位老師＋2 組不同裝置**：已依第 2 版流程完整走完（依回報）。
- **T067 真實副本與服務帳戶**：Google Cloud 服務帳戶金鑰、Drive API 與 Azure 設定已完成；以真實副本測試關題寫回、改判、登出與重啟後寫回（依回報）。
- **未確認的項目**：兩組共同確認與真實 Google 往返、實體手機、投影的細節，本次回報未逐項說明。若這些在 T029 的範圍內，需要另外確認；本紀錄不推定已涵蓋。
- 本次只更新文件，沒有 commit、push 或部署。
