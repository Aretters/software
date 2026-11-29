# 010 實作與驗收紀錄 [010-UI]

日期：2026-11-27。開發中，不是共同交付完成。

## 確認與環境

- 兩組共同確認：待確認；沒有將本次單方實作指令視為兩組同意。
- 真實手機、投影、Azure、Google寫回與真人驗收：未執行。004至009原狀態不變。
- Node v24.22.3；Git 2.55.0.windows.5；沿用既有依賴。
- .gitignore已有node_modules/dist/build/coverage/test-results/.env*/credentials/資料庫等保護；專案private，未發布npm；無Docker、ESLint、Prettier、Terraform、Helm設定，無需新增相應忽略檔。
- requirements.md：16/16通過；檢查表唯讀。無擴充hooks。

## 14項配置基線

參考提交固定714d05db8469d29b3fc80a9b1e6e149190bf8f7b。每筆目標及保留差異引用[page-differences.md](page-differences.md)同名項；實作前全部pending。

| ID與角色／階段 | 目標與保留差異 | 狀態 |
|---|---|---|
| UI-01 未登入入口 | 同一入口可辨認角色與課程／一般活動目的地；保留本系統現有Google及非Google登入，不改成Firebase或教師共用密碼（見page-differences同項） | pending |
| UI-02 登入後導覽 | 固定工作區導覽與帳號選單，顯示目前課程／工作區；目的地保留現有權限與返回脈絡（見page-differences同項） | pending |
| UI-03 我的帳號 | 帳號資料獨立目的區、選單可到達，UID按鈕與提示正確；不額外索取email或頭像權限（見page-differences同項） | pending |
| UI-04 我的課程 | 卡片列表及快捷操作，清楚分辨本組／授課／助教；空清單有可行下一步，不改課程所有權（見page-differences同項） | pending |
| UI-05 加入／建立小組 | 兩個獨立目的區，保留課程碼、組名、密碼及現有驗證；不改固定組籍或密碼規則（見page-differences同項） | pending |
| UI-06 課程活動／學生總分 | 頂部摘要與活動卡片對齊，009所有分數狀態及更新按鈕保留；不移植背景輪詢（見page-differences同項） | pending |
| UI-07 課程管理／排行 | 既有操作分至相同語義入口；本課管理在課程脈絡，帳號級工具在管理入口；保留教學帳號學生榜單限制，不新增權限（見page-differences同項） | pending |
| UI-08 老師建活動／匯入 | 入口提供建立方式選擇與清楚下一步，保留原建立／匯入副作用與防重；此輪不要求複製對方「預覽後才建立」交易語義（見page-differences同項） | pending |
| UI-09 老師準備中 | 準備預設活動設定，題目與計分及小組分區；不完整仍不能開始；原規則及快速建題保留（見page-differences同項） | pending |
| UI-10 老師作答／批改 | 作答與批改為主區，題目導覽在旁或手機上方，工具另區；保留批次／復原、合法開關題與結束確認，私有批改不放公用投影（見page-differences同項） | pending |
| UI-11 老師結果／工具 | 結果摘要／排行、待批改返回入口、更多工具分區；保留學生可看原授權回放的既有能力，不照搬對方僅教師入口限制（見page-differences同項） | pending |
| UI-12 學生準備／作答 | 摘要→題目與共用下注→送出／回饋順序對齊；保持題組一次交卷、原鎖定、防重、優先與截止，不新增提示音或正誤印章（見page-differences同項） | pending |
| UI-13 學生成果／歷史 | 導覽目的地與成果區一致；保留本組隔離、已公布限制、009課程摘要，不擴充或縮減原歷史權限（見page-differences同項） | pending |
| UI-14 桌面／手機互動 | 1280桌面、390及360手機使用相同目的地，目錄可收合，鍵盤可操作，寬表局部捲動；顏色字型可不同（見page-differences同項） | pending |

## 實際自動化紀錄

| 指令 | 實際結果 |
|---|---|
| npm.cmd test -- apps/web/src/courses-view.test.tsx apps/web/src/student-course-summary apps/web/src/enhancements-code-copy.test.tsx apps/web/src/enhancements-rules-view.test.tsx | 基線5檔25項通過 |
| npm.cmd test -- apps/web/src/navigation/route.test.ts | 新增12項；先用佔位實作確認12項行為斷言失敗，再實作後12項通過。首次缺模組不算行為測試證據。 |

## 真人驗收完成紀錄（2026-11-29）

依本人回報，記錄日期 2026-11-29；詳細日期、裝置型號、截圖檔案未另行留存。

- **T033 瀏覽器三尺寸**：已完成，依回報在 1280×800、390×844、360×800 檢查正常、空資料與長內容，並有截圖。
- **T039 14 項配置**：已由老師、兩組獨立學生、助教、管理員，用實體手機與投影，在現有 Azure 環境走完。
- **測試版本**：依回報，測試的網站版本包含 PR #11 的修正（刪除課程位置、一列操作按鈕、參考答案移到更多工具）。
- **仍未確認**：兩組共同確認，本次回報未提及，保持待確認，不推定已完成。
- 負載未執行，本次未回報，保持未執行。

## 各階段已實作內容

| 任務／階段 | 實作及自動化證據 | 仍待人工核對 |
|---|---|---|
| T001–T006 | 建立14筆配置基線、記錄共同確認待確認；Node24基線25項通過；安全route解析12項正常／邊界通過；可信身分及延遲fixture | 共同確認未取得 |
| T007–T014（US1） | WorkspaceShell/Nav、課程卡片、帳號／加入／建立小組／管理目的區；實際main入口push/popstate及錯誤回退；同owner讀取去重、晚到不重開頁；009與UID回歸。第一階段8檔42項通過，後續加入真實入口測試 | UI-01至07實際畫面仍pending |
| T015–T023（US2） | 受控五工作區及owner／TA合法矩陣；來源選擇不寫入、原建立及匯入交易保持；設定與題目首次進入後保留；結果／批改／工具各一份；TA無開關題／寫回／CSV／Report／Replay／Clusters；本人批次由伺服器最終驗證；回復文字不再保證他人批次可復原。草稿離頁可取消，忙碌中不跨活動，切tab保留requestId | UI-08至11真人操作仍pending |
| T024–T028（US3） | StudentWorkspace依組別摘要→狀態→題目與交卷→已公布成績整理；Join仍單份view，原QuestionAnswer／Answer及key不變；同組／generation隔離測試，原0–3、題組單筆、優先／截止／重連／隱私及009摘要沿用回歸 | UI-06、12、13實機仍pending |
| T029–T032（US4） | 桌面目錄、≤1120px收合、360px換行與局部表格捲動；一般nav、aria-current、hidden/inert、互斥選單、Escape回焦與標題焦點自動測試通過 | jsdom不證明實際尺寸、Tab行為或無水平溢出；T033未完成 |
| T034 | 新整合測試2項：實際各phase的TA工具拒絕、admin不自動有活動資格、原批改與本人undo、撤TA後拒絕；原各版次／計分／截止／安全寫回套件一併回歸 | 真人跨端仍待驗收 |
| T035 | 真實Prepare／Join／Courses及原useActivityView跑8情境B/N各30秒；先預訪所有合法區，再切10次；view計數一致、ETag保留、panel初始化GET0、業務寫入0；原DisplayStatus／TopFive／Chat必要輪詢列other而非初始化 | 不是40／80台真實瀏覽器 |
| T036 | runner新增選用--ui-trace，核對8情境、數值、passed與產品來源雜湊；拒絕缺漏／不符證據。原40／80端情境、資料量、摘要及送答負載保持；40端補足以送答起點計至少15秒的量測斷言，不縮短原負載 | 最終負載數值於下節記錄 |
| T037 | 全套159檔440項通過；最後導航／草稿補強後另跑prepare／實際入口／trace11項與入口取消離頁1項通過；typecheck/build通過 | 不代替真人及Google實際寫回 |
| T038 | 三圖對照實際容器、雙generation、最終權限及原資料owner；PlantUML CLI -checkonly與PNG生成退出0，三張逐張目視可讀 | 不將圖碼核對視為人工流程通過 |
| T039 | 已完成（依本人回報，2026-11-29）：老師、兩組學生、助教、管理員以實體手機與投影，在現有 Azure 環境完成 14 項配置 | 兩組共同確認仍待取得 |
| T040 | 完成證據與待驗收彙整，規格／計畫／指南同步目前階段 | 不宣稱全部共同交付 |

## 重現指令與實際結果

```powershell
npm.cmd test
npm.cmd test -- apps/web/src/ui-entry-navigation.test.tsx apps/web/src/prepare.test.tsx apps/web/src/ui-workspace-trace.test.tsx
npm.cmd test -- tests/integration/ui-alignment-compatibility.test.ts
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
```

第一次全套有4項OAuth回呼因執行環境EACCES失敗（422項通過）；沒有降低安全斷言或修改OAuth產品程式。允許測試連回127.0.0.1後，原OAuth5項及完整159檔440項均通過。建立工作區後，原prepare測試需先按「題目與計分」再匯入，已依新旅程調整；其原答案格H5斷言保持。

完整輸出保存在忽略目錄test-results/ui-alignment/；追蹤文件只記計數與雜湊，不記UID、答案、cookie、密碼或憑證。

## 圖碼對照與CLI

WorkspaceShell/WorkspaceNav→main及課程入口；CourseWorkspace→Courses；TeacherWorkspace→Prepare唯一view；StudentWorkspace→Join唯一view。teacher Live/Results分離批改與工具，DisplayStatus對TA唯讀，ScoringControls隱藏TA生命週期按鈕；原端點及DB/schema無變更。類別圖為概念模型，不要求新增同名資料庫表。

```powershell
& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar './test-results/tools/plantuml.jar' -charset UTF-8 -checkonly './diagrams/ui-alignment-*.puml'
& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar './test-results/tools/plantuml.jar' -charset UTF-8 './diagrams/ui-alignment-*.puml'
```

兩指令退出0；組件圖、類別圖、時序圖及同名PNG已同步、逐張目視檢查。這些CLI是在現有本機工具位置執行，未新增依賴。

## 需求覆蓋與未交付事項

12項FR與5項SC的任務對照沿用tasks.md Coverage（17/17有任務），但「覆蓋」不代表所有人工驗收完成。SC-001／SC-003及SC-005真人部分仍待T033／T039；14筆配置仍pending，沒有用自動化或原始碼比對代替同尺寸真實截圖。共同確認也仍待取得。

未提交、推送、合併或部署；未變更.env.local、credentials或正式資料庫／Google表格。

## 最終同版本負載結果（實際執行）

- appRevision：`57aae157cc129751b7ca6e1cac5942267e7248d2fa52eabd4024f1d3684d6c62`。
- trace SHA-256：`fd4b120180bb63bb057291629ef8d2324d2a39ebaa3f0d7e7c0d9621978cf19b`。
- 前端8情境全部通過；兩個帶--ui-trace的profile均退出0，來源雜湊相同。

| profile／輪次 | 送答／過載結果 | 摘要查詢 | 恢復 |
|---|---|---|---|
| classroom 第1輪，40端 | p95 55ms；10接受、30同組防重；15004ms | 8/s，共120次，p95 10ms | 正常情境 |
| classroom 第2輪，40端 | p95 45ms；10接受、30同組防重；15004ms | 8/s，共120次，p95 9ms | 正常情境 |
| classroom 第3輪，40端 | p95 41ms；10接受、30同組防重；15002ms | 8/s，共120次，p95 7ms | 正常情境 |
| overload recovery，80端×60秒 | 原160送答/s；9720次要求；狀態{"200": 140, "409": 3639, "429": 5941}；40筆有效收件 | 16/s，共1041次，p95 8ms | 13ms，另5次連續探測通過 |
| overload end，80端×60秒 | 原160送答/s；9720次要求；狀態{"200": 140, "409": 3640, "429": 5940}；40筆有效收件 | 16/s，共1041次，p95 8ms | 13ms，另5次連續探測通過 |

保留100場×10單位×2子題與10組資料；409包含原同組防重／關題／結束拒絕，429為清楚過載拒絕，沒有500或連線失敗。原runner完成原序、接受答案筆數、計分與恢復斷言，沒有用導航請求替換送答。曾出現小數排程的TimeoutNegativeWarning，Node將負值延遲調為1ms；兩輪仍各60秒、所有斷言及退出碼通過。真實Google服務未參與，手機與Azure負載未宣稱通過。

最終任務：40/40完成；T033、T039 已於 2026-11-29 依本人回報完成。共同確認仍待取得。
