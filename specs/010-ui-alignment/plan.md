# Implementation Plan: 010 介面配置與操作流程對齊 [010-UI]

**Branch**: main（實際Git分支；setup腳本顯示的010-ui-alignment為功能識別）
**Date**: 2026-11-27 | **Spec**: [spec.md](spec.md) | **Constitution**: 2.2.0
**Status**: 實作及自動化驗證已完成，詳acceptance.md；010共同確認、手機／投影／雲端人工驗收未完成。

## Summary

依[14項逐頁差異](page-differences.md)及三圖重組入口、課程卡片、帳號選單、老師五工作區與學生資訊順序。沿用現有前端與原操作，不引入Firebase、路由框架、新後端端點、資料表或計分變更。配色及字型沿用本系統主題；對齊的是配置、按鈕所在區域與操作順序，不是像素複製。

## Technical Context

- **Language/Version**: TypeScript5.9、React19；伺服器Node24.x保持。
- **Primary Dependencies**: 現有React、Vite6.4、CSS與瀏覽器History；無新增執行依賴。
- **Storage**: 無新資料表／migration；僅現有隔離草稿與本頁記憶體導航狀態，不存新授權資料。
- **Testing**: Vitest5.1、jsdom及既有整合／負載工具；真實瀏覽器畫面與實體手機另行驗收。
- **Target Platform**: 既有本機雙入口及Azure單一HTTPS入口；桌面／手機。
- **Project Type**: 既有monorepo的前端配置重組。
- **Performance Goals**: 同活動一份view輪詢；穩定revision連切10次已訪問工作區新增初始化GET0、業務寫入0；40端送答p95≤2秒、80端160次/秒兩輪各60秒，退載5秒內恢復。
- **Constraints**: 不改角色、題組下注、4／2／1、優先3秒、截止、歷史版次、Google與寫回保護；009手動更新保持；本次不部署。
- **Scale/Scope**: 4個US、UI-01至UI-14、1280×800／390×844／360×800；1120px以下收合目錄。

## Constitution Check

| 原則 | 設計前 | 設計後檢查 |
|---|---|---|
| I 共用與追溯 | 通過設計門檻 | 使用[010-UI]及spec各FR的[F-01]至[F-15]關聯；010共同確認待取得，不宣稱共同啟用 |
| II 角色／階段 | 通過 | URL不授權；可信role／viewerRole／membership決定合法畫面，後端原拒絕維持，舊版不升版 |
| III 收件／計分 | 通過 | 原submit、判分、復原與intents保留；導航沒有寫入，不重排或重算 |
| IV 安全寫回 | 通過 | 只重放原同步狀態及原明確操作；不增scope、目的地或額外寫入者 |
| V 可重現驗收 | 通過設計門檻 | quickstart定義正常／邊界、請求軌跡、原負載及人工證據；未執行項目保持未完成 |
| VI 圖表優先 | 通過 | 三圖對應下節的容器、導航模型及時序；修改PNG已同步，實作後仍要圖碼核對 |
| 輸入與機敏資料 | 通過 | 白名單解析URL；UI不存密碼／正解／憑證，原驗證與錯誤保留 |

無豁免；設計通過不等於功能、負載、真人或共同交付通過。

## Phase 0 — Research

已完成[research.md](research.md)：資料擁有者、URL相容、面板生命週期、建立意圖與手機互動決策。唯讀研究核對了useActivityView、useResult、QuestionEditor、ActivityRules及draft-store；無待釐清設計阻塞。

## Phase 1 — Design

### 1. 共用導覽與目的地

新增navigation/route.ts集中解析既有query及新screen／work白名單，main.tsx改用此解析結果。WorkspaceShell與WorkspaceNav只接收已驗證脈絡及導航回呼，不自行fetch、登入或建立活動。公開投影仍是獨立簡潔頁，不套入私有工作區。

保持既有leaderboard→history→courses→活動入口的優先序。Courses目的區採同一Courses資料擁有者及ownerGeneration／navigationGeneration；同課account／course／leaderboard切換使用原有已讀資料，首次進課仍原GET驗權，009更新按鈕保留。URL、返回前進、Google登入回原courses入口的契約見[導覽契約](contracts/ui-navigation.md)。無額外Google scope或session合併。

UI-only screen值不得提升角色。Google帳號可見帳號資料，原教師／活動session仍保留原功能，不硬轉Google課程登入；頁首依可證明資料顯示一般角色選單或Google帳號選單，沒有可信UID時不造UID。

### 2. 老師工作區

Prepare維持teacher、activity、live、busy、pending建立意圖、匯入預覽與原回呼。新增TeacherWorkspace容器，以props把既有元件分區；不在容器再呼叫useActivityView，也不以work作Prepare或QuestionAnswer的key。

| 分區 | 既有內容重組 | 保護 |
|---|---|---|
| settings | ActivityRules、TimerSetting、來源選擇與合法開始操作列 | 原保存／開始驗證；phase非prepare不修改定義 |
| questions | QuestionEditor、原Google授權／服務帳戶提示、預覽及匯入 | 原預覽與匯入副作用；next只導航不再建立 |
| monitor | ScoringControls、ProgressFilter／GradingBatch、原合法參考答案、題目導覽與DisplayStatus | 題目選取只是老師篩選；開／關題、結束等owner操作獨立控制 |
| results | 原成功答案、正式結果、排行與回批改入口 | 正式結果版本與原可見欄位不變 |
| tools | 原CSV、Report、Replay、Clusters及原合法同步／查核入口 | 按原階段／版次／角色保留，原不合法入口不新增 |

抽離Live／TeacherResults／ExtendedResults中的重複容器呈現，單一ProgressFilter、ScoringControls等不可在隱藏results與monitor各掛一次。以同一owner容器持有資料，分區共享，不透過複製元件實例達成位置搬移。

助教在Prepare原viewerRole=assistant分支只保留既有查看／批改；開題、關題、開始、結束、刪除、改設定與題目定義不出現在助教可操作區。已按 [工具權限矩陣](contracts/tool-permissions.md)逐項固定：TA可classroom已關題判分／批次及本人批次復原，可讀原progress／audit／display-status；不可CSV／Report／Replay／Clusters、寫回管理及參考答案編輯。路由allowAssistant但最終owner驗證拒絕的工具仍不可用，不改伺服器政策。

### 3. 學生與課程配置

Courses拆純呈現的課程卡片、帳號頁、分開join／create-team、owner管理表單與排行榜目的區；原api/request與generation由Courses管理。學生的009 summary依目前myGroup對帳，未參加／pending／0／負分／暫定全保留。管理員只是既有授予教師表單的新位置。

Join維持學生session與useActivityView，StudentWorkspace以活動摘要→狀態／倒數→QuestionAnswer或歷史Answer／BatchAnswer→回饋／原已公布成績→原聊天／工具組織。第2版仍由QuestionAnswer處理題組單筆下注，不能拿歷史BatchAnswer取代或改掉逐小題歷史語義。結果、報告及原可看回放能力不因參考組不同而刪除。

### 4. 面板、請求與草稿

採合法panel首次訪問掛載、之後同activity／role保留；hidden＋inert隔離未選區域並移動焦點。任何panel初始化讀取只能出現一次，原revision更新依既有effect；不增加定時器或依work重新抓取。共享資料必要時提升至原owner，以props供呈現；不新增全域網路快取。

教師編輯state、選項ID、intents與未保存設定不得因切work消失。跨活動或離開合法phase前需保留到原隔離範圍或提示dirty；身分失效要立即撤銷私有顯示，dirty不能阻止。學生草稿key與成功收件對帳、送出requestId不變。頁首導覽也必須走同一dirty／pending守門，不以直接location.assign繞過。

### 5. 手機與鍵盤

既有style.css變數為主，新增workspace class：桌面頁首導覽＋右側帳號、老師題目側區＋主內容；≤1120px改收合目錄與題目上方導覽。主內容min-width:0、長字可換行，寬表限定自身scroll region。無新動畫、音效或品牌素材依賴。

導航使用一般nav按鈕／連結及aria-current，Tab逐項、Enter／Space啟動；不是宣稱完整ARIA tab widget。關閉浮層焦點回觸發器，完成導航聚焦標題，hidden區不可被聚焦。保留ConfirmDialog原取消優先與Escape行為。

### 6. 三圖映射

| 藍圖 | 設計對應 |
|---|---|
| [組件圖](../../diagrams/ui-alignment-components.puml) | WorkspaceShell／WorkspaceNav→Courses、TeacherWorkspace、StudentWorkspace→原owner及可信業務邊界 |
| [類別圖](../../diagrams/ui-alignment-classes.puml) | PageAlignmentItem、NavigationContext、WorkspaceState映射資料模型；不建立新表 |
| [時序圖](../../diagrams/ui-alignment-sequence.puml) | 原登入／組籍驗證、合法預設區、純切頁、原明確操作與離開脈絡失效 |

圖為主要藍圖；stage預設僅指老師work，學生依原等待／作答／結果顯示。實作後以FR及UI-ID驗證圖碼一致。

## Project Structure

```text
specs/010-ui-alignment/
  spec.md
  page-differences.md
  plan.md
  research.md
  data-model.md
  contracts/ui-navigation.md
  quickstart.md
  checklists/requirements.md
  tasks.md                         # 實作完成項目已勾選，人工保留
apps/web/src/
  main.tsx                         # 既有入口，集中解析及共用外殼
  navigation/route.ts               # 已新增：URL解析及安全目的地
  navigation/WorkspaceShell.tsx     # 已新增：資料無關的配置與選單
  navigation/WorkspaceNav.tsx       # 已新增：選取、焦點及收合
  courses/Courses.tsx               # 原資料owner，保留009
  courses/CourseWorkspace.tsx       # 已新增：分開目的區與卡片
  teacher/Prepare.tsx               # 原資料／操作owner
  teacher/TeacherWorkspace.tsx      # 已新增：合法五區與單例面板
  teacher/Live.tsx
  teacher/Results.tsx
  results/ExtendedResults.tsx       # 原工具拆呈現，維持原權限
  student/Join.tsx                  # 原資料owner
  student/StudentWorkspace.tsx      # 已新增：學生順序與回饋
  student/QuestionAnswer.tsx
  style.css
  ui-navigation.test.tsx           # 已新增
  ui-course-workspace.test.tsx
  ui-teacher-workspace.test.tsx
  ui-student-workspace.test.tsx
  ui-workspace-lifecycle.test.tsx
```

沿用api/useActivityView、api/request、api/draft-store及既有後端契約，不為純UI修改server或migration。測試負載可擴充tests/load與現有fixture；程式與測試已新增，結果見acceptance.md。

## 需求、頁面與驗證對照

| UI-ID | FR／US | 實作面與獨立驗證 |
|---|---|---|
| UI-01 | FR001、002、US1 | main入口與原登入並存，無權直入拒絕 |
| UI-02 | FR002、009、010、US1／4 | Shell／Nav，舊URL、popstate、焦點及脈絡失效 |
| UI-03 | FR002、003、US1 | 帳號目的頁、UID複製及登出，原CodeCopy回歸 |
| UI-04 | FR003、US1 | 課程卡片、owner／ta／student標示及空狀態 |
| UI-05 | FR003、009、US1 | 分開小組表單，原正常／空值／密碼拒絕 |
| UI-06 | FR004、US3 | 009摘要及更新、同名跨課、換組與0／pending差異 |
| UI-07 | FR003、004、009、US1 | 原管理及榜單合法性，不新增管理權 |
| UI-08 | FR005、009、US2 | 來源切換無寫入，原requestId重試不重建 |
| UI-09 | FR005、006、US2 | 準備預設、dirty草稿、開始前驗證 |
| UI-10 | FR006、009、US2 | 批改區、題目篩選、單例資料、不擴助教權 |
| UI-11 | FR006、007、US2 | 結果預設、回批改、保留原工具及歷史版次 |
| UI-12 | FR008、009、US3 | 題組一次交卷、鎖定、防重、倒數與優先 |
| UI-13 | FR004、007、US3 | 本組成果／報告／歷史保留及隱私 |
| UI-14 | FR010、US4 | 三尺寸、鍵盤、收合與局部表格捲動 |

FR011及FR012橫跨全部14項；SC001→逐項對照證據、SC002→角色／舊版回歸、SC003→真實尺寸與鍵盤、SC004→請求／草稿測試、SC005→原負載加前端請求軌跡核對。

## 實作與驗證順序（非tasks清單）

先記錄共同確認與人工現況，再做純route／導航外殼；完成US1課程與帳號分區後驗證009不退步。接著分拆老師工作區但保持資料owner與單例panel，再整理學生順序，最後手機／焦點、權限／歷史／寫回回歸、負載及14項真實畫面核對。每階段先定正常與邊界測試，執行結果記入後續acceptance.md，不在本輪代勾。

## Complexity Tracking

無憲章豁免。拒絕更換路由／身份系統、跨頁新授權模型、額外輪詢與計分器。新增元件只作呈現與受控導航，資料與操作維持原owner。

## U1／U2／U3修訂（2026-11-27）

- U1：以contracts/tool-permissions.md固定角色×phase×工具範圍，包含路由與最終worker不一致及批次只准建立者本人復原。原工具表的「按角色」均引用此矩陣，不再留待實作猜測。
- U2：同資料owner切screen／work只改navigationGeneration；ownerGeneration不變，未完成GET共用且可更新原快取、不能導航。已發寫入回應記原操作，不取消視同回滾。換角色／帳號／課程／活動／組籍才使舊owner失效；原unknown與重試政策保持。詳request-lifecycle契約及data-model。
- U3：先產出8情境B／N30秒軌跡，再以--ui-trace參數讓原負載runner核對schema、情境與產品來源內容雜湊；兩個負載profile及軌跡都通過才算010聯合通過，否則明列失敗／未執行。新增參數只屬測試工具，不改產品API；詳load-validation契約。

執行結構補充：tests/load/run.ts及tests/load/ui-trace.ts預計驗證manifest；tests/fixtures/ui-alignment-trace.ts定義證據格式與fixture。test-results/ui-alignment/trace.json是忽略的測試產物，不含私有payload。原40／80端資料與送答量不減，不聲稱實體瀏覽器負載。

修訂後憲章重檢：保留原角色／階段與安全寫回；分頁不新增授權或寫入；相同來源版本及固定條件驗證可追溯。無新增豁免。40項任務仍全未完成，010共同及人工驗收仍未執行。

## 2026-11-27 實作紀錄

依010任務實作導覽、課程卡片、老師五工作區及學生資訊順序，保留原權限、資料owner、歷史版次、計分與寫回端點。正常、邊界、相容與請求／負載證據見[acceptance.md](acceptance.md)。T033、T039及共同確認未完成；沒有部署。T035的8情境軌跡獨立在ui-workspace-trace.test.tsx，原生命週期邊界仍在ui-workspace-lifecycle.test.tsx。
