# Implementation Plan: 與OpenSpec組功能一致／新活動固定第2版

**Branch**: `main`（實際Git分支，未建立或切換） | **Date**: 2026-11-26 | **Spec**: [spec.md](spec.md)

**Feature**: `007-openspec-parity` | **Constitution**: 2.2.0（US9／US10／US11 對照見 spec.md 末節）

## Summary

依FR-018～024移除老師建立畫面的006勾選，所有首次新建入口固定保存`classroom-v1`／edition2；既有活動按保存政策運作，包含改版前仍prepare的活動。成功建立的重送必須先按原receipt契約驗證，不能以新預設改算舊摘要。普通活動、課程活動與Demo共用writer建立政策，課程歸屬納入操作作用域，禁止重播補掛或轉掛。

原US1～7的整組計分、多選、開關、倒數、排行、聊天、安全寫回與刪除保留；本輪另明確新建立政策來源的第2版逐題優先須使用本場已公布總分，不改原遷移或歷史資料。本輪為Phase0/1設計及使用者要求的任務同步；沒有實作、跑功能測試、部署或合併PR。既有完成項與T029人工／共同驗收保留，新政策以T031～047另行驗收。

三張[組件圖](../../diagrams/openspec-parity-components.puml)、[類別圖](../../diagrams/openspec-parity-classes.puml)、[時序圖](../../diagrams/openspec-parity-sequence.puml)及同名PNG是主要藍圖。建立政策、保存版次、原成功操作與舊流程分派各自對應下列模組，具體決策見[research.md](research.md)。

## Technical Context

**Language/Version**: TypeScript strict／Node24 type stripping，React19。
**Primary Dependencies**: 既有Fastify5、better-sqlite3、Vite、Vitest與Google整合；不新增外部服務或升級套件。
**Storage**: 單SQLite writer、既有FIFO；沿用`activity`、`activity_rules`、`create_operation`、`operation_receipt`及008課程關聯。本修訂不需新migration；001～008已發布SQL／checksum不變。
**Testing**: Vitest、jsdom、隔離SQLite與舊契約fixture、假Google、actual main本機／cloud煙霧；真人與共同驗收另列。舊125檔325項等數字僅屬既有歷史紀錄，本輪未重跑，不當作新版基線通過。
**Target Platform**: 本機雙入口、005單一HTTPS cloud入口；保留角色cookie、008教師／助教與課程權限。
**Project Type**: 現有monorepo增量修訂，不另建應用程式或分支。
**Performance Goals**: 既有40端三輪p95≤2秒，80端160次/秒各60秒recovery/end、退載≤5秒；建立洪水沿有界FIFO拒絕，不能阻塞已接受作答。版次不同的負載結果分開記。
**Constraints**: 建立名稱trim後1～80 code points且無控制字元；requestId UUID；durationSeconds為null或1～3600整數；普通body4KiB；重播不寫回Google、不升版、不重算。不得以測試旗標在正式入口建立舊版。
**Scale/Scope**: 8個故事、25項需求（含FR-011a）／7項SC。新增政策集中US8；008帳號課程既有責任不重新設計，只接同一建立契約。

## Constitution Check

| 原則／門檻 | 本次設計 | 結果 |
|---|---|---|
| I 可追溯與共同確認 | FR-018～024對應US8、SC-004～007及新增T031～047；原共同／人工狀態不代勾 | 設計通過，交付門檻保留 |
| II 新建固定2／角色與既有相容 | 所有入口共用政策；writer重驗teacher資格與課程owner；prepare也按原版次；無公開新建舊版通道 | 設計通過 |
| III 同版計分與重播 | 先核原操作格式／scope，再套新預設；無歷史補版／補分；原收件／判定／帳本不變 | 設計通過 |
| IV 原格安全 | 建立與重播無Google I/O；同步設定、授權、原格、目的地與unknown保護全部保留 | 設計通過 |
| V 可重現驗收 | 6種新建、12種既有、10次重播、錯誤及零外部寫入；自動化與真人結果分開 | 設計通過，測試待實作 |
| VI Diagram First | 以三圖為藍圖，補scope／receipt與舊活動分派；變更後CLI重產PNG並檢視；最後圖碼核對待實作 | 設計通過 |

無需違憲例外；歷史DDL預設1是舊資料相容機制，不是公開新建政策。建立服務必須顯式寫2。

## Project Structure

### Documentation

```text
specs/007-openspec-parity/
  spec.md / plan.md / research.md / data-model.md
  contracts/http.md / quickstart.md / tasks.md / acceptance.md
  checklists/requirements.md
diagrams/openspec-parity-{components,classes,sequence}.{puml,png}
```

### Source Code（下列新增檔案為規劃，尚未建立）

```text
apps/server/src/activity/create-policy.ts       # 共用writer新建／歷史重播政策
apps/server/src/activity/teaching-engine.ts     # 既有classroom-create委派
apps/server/src/activity/prepare.ts             # 舊helper保留供歷史相容／隔離seed
apps/server/src/http/prepare-routes.ts          # 普通活動建立／錯誤映射
apps/server/src/courses/courses.ts              # course scope與原子綁課
apps/server/src/http/course-routes.ts           # 保留008權限與200契約
apps/server/src/db/worker.ts                    # 共用命令與交易
apps/web/src/teacher/Prepare.tsx                # 移除checkbox／固定2／保留原pending意圖
apps/web/src/courses/Courses.tsx                # 相同新建規則，不放寬owner
apps/server/src/sheets/verify-classroom.ts       # 新版工具明示2
tests/fixtures/{teacher-onboarding,bonus,scoring,enhancements}/
tests/integration/new-activity-{policy,replay,compatibility,flow}.test.ts
apps/web/src/new-activity-policy.test.tsx
tests/load/{run,enhancements-mixed,display-timing}.ts
```

**Structure Decision**: 以`create-policy.ts`承接建立與重播邊界，不再讓HTTP依是否帶rulesVersion選擇舊建立helper；保留既有活動讀取／作答serializer按rules列及edition分派。Demo沿同一UI，不建立特例服務。

## Phase 0 — Research

本機唯讀研究已確認：老師UI與HTTP仍有opt-in分支；核心省略edition仍為1；課程已傳2但重播可能誤綁課；舊fixtures及工具依省略參數取得1。具體來源、Decision／Rationale／Alternatives見[research.md](research.md)。沒有未決技術選型或待詢問的需求。

## Phase 1 — 新建立與重播設計

1. **外層輸入與權限**：沿Host／Origin／JSON／4KiB及欄位白名單，驗UUID、名稱、型別；teacher session、Google teacher grant與課程owner皆在writer再次核對。語法上可辨識的舊版參數先保留供重播比對，不在查原操作前全部拒絕。
2. **唯一操作作用域**：主鍵仍為`(teacherId,requestId)`，跨普通／不同course重用即衝突，不另造每課程獨立主鍵。trusted scope從路由及已驗owner推導，禁止body指定actor／scope／courseId。
3. **優先解析原成功操作**：查create_operation及原receipt；以原kind選凍結解析器。`classroom-create`使用原預設edition1與原canonical欄位，`create-intent`使用原名稱與profile/duration意圖，名稱限定歷史列只允許可核對的最小舊要求。不得用活動目前可變名稱／timer偽造原建立意圖。
4. **新格式**：只有不存在原成功操作時，缺省規則正規化為`classroom-v1`／2／extended；明示1或base拒絕。新receipt kind採`activity-create-v2`，digest包含actor、可信scope、名稱、duration及固定政策；scope及規則快照隨原建立回應持久保存，供重播驗證。
5. **原子建立**：同一writer交易完成活動、rules版次2、create_operation及receipt；課程活動的course_id亦在該交易保存。配置6位活動碼時檢查全部活躍碼，沿有限10次嘗試；無可用碼或交易失敗不留下孤立活動。
6. **課程重播**：原活動course_id必須等於本次可信scope；普通活動只能重播普通建立。禁止在重播時UPDATE course_id IS NULL補掛、轉掛，或回傳與實際活動不同的courseId。
7. **前端與pending草稿**：新意圖固定傳版次2並顯示說明，無006checkbox。保留同名操作UUID、busy及失敗保留輸入。現有`buzzer-create-<teacherId>`的舊pending payload須按原欄位／省略狀態重試，不先補2；若原未成功且明確舊版被拒，提示使用者明確開始新操作，不自動改舊意圖重送。角色隔離、損毀storage處理與不儲存秘密維持。
8. **既有資料與fixtures**：DDL DEFAULT1與001～008原checksum保留；不加UPDATE掃描或migration。歷史base／extended／edition1 fixture改用隔離舊DB或資料種子，保留原成功receipt；不可為測試保留公開舊版建立旗標。新公共入口fixture預期2，不能把舊分數斷言改成新版後宣稱舊相容。
9. **工具與負載**：verify-classroom、display-timing的新活動明示2；負載分開歷史edition1 seed與edition2公開建立情境，輸出保存實際edition。規劃於test:load增加僅classroom-v1可用的`--rules-edition=1|2`（預設1僅表示歷史隔離fixture，不是公開建立預設）；2的設定流程必須走共用新建立服務。未知旗標／錯型別拒絕，不靜默跑舊版。
10. **輸出與錯誤**：普通建立201、新建重播200；課程保留008的200，不藉狀態碼判斷是否新建。明確舊版首次新建400 NEW_ACTIVITY_RULES_REQUIRED；不同意圖／scope409 REQUEST_CONFLICT；其餘見[HTTP契約](contracts/http.md)。舊成功回應按原契約保留，不硬補第2版欄位。

## 既有US1～7設計（持續保留）

1. **規則版本**：`activity_rules.rules_edition`（1／2），建立 006 活動時寫入 2。所有新分支以 edition 判斷。
2. **題組計分**：`reconcileScores` 在第 2 版改為整單位重算 —— 依各組在單位內最早的收件序排序，彙總單位狀態後套用同一個 `calculateScores`，結果寫在單位第一小題；其餘小題記 0 並沿用相同的暫定原因。`resultsSnapshot` 在第 2 版以單位彙總狀態決定得主，套用到單位內所有小題。
3. **多選**：`question_definition.choice_mode`；正解存在 `question_correct_option`，學生選項存在 `submission_option`；送出時排序並驗證，自動判定以集合相等決定。
4. **押注開關**：`question_unit.wager_enabled`，準備中可改、開始後由觸發器凍結。
5. **保底開關**：`activity_rules.priority_enabled`；`freezePriority` 在關閉時採 source='none'、不建立名單。前場自動配對 `previous_auto_match` 於開始時依正規化組名建立 `previous_group_mapping`；無配對時視為 none。
6. **逐題倒數**：第 2 版逐題模式不設 `activity.deadline_at`，改在開題時設 `question_unit.deadline_at`；`DeadlineScheduler` 一併掃描到期單位並排入同一 FIFO 的 `expire-unit`，關題；若已無未關閉單位則結束活動。
7. **前五名**：查詢 `top-five` 由 `publishedScores` 取前五列。
8. **聊天**：`activity_chat_message`；`chat-post` 經 writer 執行（requestId 去重、200 字上限、每組每秒限制）；結束交易刪除訊息。
9. **自動寫回**：`activity_rules.sync_after_close`＝1 時，`refreshDisplay` 只處理已關題目，值為「答案（組名）」或「參考答案（老師答案）」，無候選還原 baseline；其餘沿用 display worker、保留與讀回。`question_definition.sheet_use_reference` 由 `question-sheet-reference` 指令切換。
10. **刪除活動**：`activity-delete` 在單一交易中寫入 `activity_deletion` 標記，依外鍵相依由子到父刪除所有含 `activity_id` 的資料列；不可變紀錄的刪除觸發器改為在標記存在時放行。存在 pending／unknown 寫回或目的地阻擋時拒絕。
11. **前端**：`QuestionAnswer` 單位一個下注、多選勾選、單位倒數、前五名側欄、聊天；`QuestionEditor` 多選與押注開關；`ActivityRules` 保底開關、同步方式、自動配對；`ScoringControls` 開題後秒數、老師答案覆寫；`Prepare` 刪除確認視窗。

以上資料模型細節繼續適用各自保存版次；FR-004以業務語意描述不重複加分，實體仍記head小題。007、008已存在的程式不代表本次建立政策已完成。008本次僅同步共用建立契約，不重做帳號、課程、助教或歷史功能。

## Execution and Validation

T031～034先建立能抓出目前缺口的正常／邊界測試，T035～040依序修改共用政策、路由、課程、UI、fixtures與工具，T045～047補題組與已公布優先後，T041～043驗錯誤／安全／6+12矩陣及回歸，T044最後記實際結果與圖碼核對。使用者已明確要求本輪同步tasks，因此追加任務，不啟動實作。

原T001～028及T030的完成標記與T029未完成標記原樣保留；T003／T028僅是原驗證，不涵蓋這次新政策。新T031～047全部未勾。新案例先列[acceptance.md](acceptance.md)為未執行；命令與前置條件見[quickstart.md](quickstart.md)。

## Post-design Constitution Check

II的新建固定2、既有prepare不升版、跨入口一致與重播保留均有契約／模型／任務；III保留原計分與順位，新建立政策來源的第2版逐題優先改用已公布總分快照；IV無任何建立導致的外部寫入；V保留T029與既有人工門檻；VI與三圖範圍一致。設計門檻通過，無新增schema或安全例外。完整功能測試、負載、圖碼及真人驗收仍待實作，不以本輪文件檢查冒充。

## 本輪修訂：U1／I1／U2／D1與使用者補充

1. U1：create-policy按可信入口與原course_id選舊轉換器；course外部最小body先還原舊wrapper的classroom-v1／2再驗classroom-create digest，standalone舊省略仍1；T032／035／037補最小course HTTP重播案例。
2. I1：重播保證限活動與成功紀錄仍在。沿原永久刪除，不新增墓碑或migration；刪除後相同UUID直接API要求依新建立政策處理（可產生新2 ID，不是復原），舊版新建拒絕。UI得知刪除／404後停止自動重送，明確新建才換UUID。T032／033／038／041補刪除前後的正常與錯誤案例。
3. U2：T040必須分版送答payload與oracle；edition2完整題組共同wager、單位head計分、其餘子題0、單一正式得主、前三速度分及重送不重算；edition1不改原基線。T043保存實際版次與負載結果。
4. D1：FR-017僅保留舊流程回歸，建立時間與三階段版次保護只在FR-020規範並交叉引用。
5. 使用者規則：新增T045～047，新建立政策來源的第2版逐題priority-snapshot.ts改取publishedScores同一資料集而非所有score_component_state，score_basis_version記public_version。開題時一次凍結並列最低、首題全0、負分、未公布判分、晚加入、之後改判、2999／3000ms、關閉保底全部驗；舊1不變，全題前場契約不變。既有整題組實作只補原子交卷、單筆加扣、單一得主及改判防重回歸。

更新後執行依賴：T031～034 → T035～040 → T045測試 → T046修正 → T047回歸 → T041～043 → T044收尾。T045預期先捕捉目前全部score state納入優先的缺口；T029與共同／人工項不勾。共47項，原完成29、未完成18；本輪未執行實作或功能測試。

### 修訂後憲章門檻

II新建固定2與舊活動快照不變；III單一題組記帳、已公布優先與原序；IV零新增Google權限／I/O；V新舊負載分版及所有新增案例待執行；VI三圖同步並重產PNG。無新增schema／框架／外部服務，技術未知已解；設計通過不等於共同或人工驗收通過。

## U3／I2 最終修訂（2026-11-26）

**U3**：create-policy.ts提供唯讀creationPolicyOrigin解析，僅精確create_operation→activity-create-v2 receipt與原固定2回應一致才是fixed-v2-published；舊kind／無標記historical，宣告新kind卻關聯損毀則POLICY_ORIGIN_INVALID。priority-snapshot.ts先依來源分派：歷史2含尚未開單位保留原全部score state／result_revision；新來源2逐題才取publishedScores／public_version。既有快照不重算，歷史重播不轉來源，不追填新標記，不改DDL、schema、版次或全題規則。

**I2唯一順序**：T031～034 → T035～040 → T045 → T046 → T047 → T041～043 → T044。T040建立分來源負載fixture／oracle，T047補優先競爭與整合，T043實跑負載，T044最終記錄。不得依章節排列或編號提早收尾。

**任務覆蓋**：T034／039舊2來源種子與原未開題算法；T035首次建立原子來源證據及重播不改；T040分來源負載；T045正常／邊界先測；T046來源resolver與優先分派；T047跨入口／UI整合；T041錯誤映射／來源偽造；T043回歸；T044圖碼檢查。追加測試內容至原未完成任務，不新增任務ID或改勾選。

**Phase0/1門檻**：來源、錯誤及依賴已定義，沒有NEEDS CLARIFICATION。憲章II/III舊規則與原優先紀錄保留；IV不涉及Google授權；V人工及功能驗證維持待執行；VI同步三圖及PNG。共47項、原完成29、未完成18；只完成規劃，不宣稱實作或部署。

補充實體核對：unit_priority_snapshot實際欄位為score_basis_version（不是先前文件誤稱的source_revision），沿原欄位保存分來源的版本，不新增欄位。publishedScores公開回應沒有groupId；抽共用內部公布分數查詢保留groupId供資格快照，公開回應仍投影原白名單，不增加內部ID。來源關聯同時驗create_operation.teacher_id=activity.owner_teacher_id，避免其他操作或擁有者紀錄誤判。

## 2026-11-26 實作銜接

本文件前述Phase0/1與未實作敘述是規劃紀錄；本次已實作create-policy、FIFO建立與課程原子歸屬、固定新版UI及原pending保留、historical／fixed-v2-published來源分派與共用內部公布分數查詢。最終驗證與未完成項以acceptance.md／tasks.md末節為準。無SQL migration改動、無憲章修改或自動部署。
