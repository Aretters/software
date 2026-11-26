# Implementation Plan: 課堂教學工具、公開排行與分離計分

**Branch**: `main`（實際 Git 分支，未建立或切換） | **Date**: 2026-11-21 | **Spec**: [spec.md](spec.md)

**Input**: 006 規格、1B／2B／3A、憲章 1.2.0 與三張 classroom-enhancements 設計圖。setup-plan 回傳的 BRANCH 是 feature 名稱，不代表實際切分支。

## Summary

以現有 TypeScript／React／單 SQLite writer 系統擴充九個故事。006 以獨立 activity_rules 記錄明確啟用，不將 bonus_profile 塞入第三種值。新增分項分數帳本支援他組改判造成的速度分移轉；沿用原收件序、FIFO、提交防重及正式結果解析。以題目 metadata、可空真實格位、模式限制與單選發布邊界支援手動建題／全題開放。組密碼驗證及Google歷史身分與原有teacher／group session明確關聯而不混用授權。Sheet 暫定展示採有界 outbox，與正式寫回共用目的地鎖及未知結果屏障。

以根目錄 [組件圖](../../diagrams/classroom-enhancements-components.puml)、[類別圖](../../diagrams/classroom-enhancements-classes.puml)、[時序圖](../../diagrams/classroom-enhancements-sequence.puml) 及同名 PNG 作主要藍圖；技術決策見 [research.md](research.md)，欄位／狀態見 [data-model.md](data-model.md)，對外行為見 [contracts/http.md](contracts/http.md)。

## Technical Context

**Language/Version**: TypeScript strict，Node.js 24；不改現有 Node 原生 SQLite ABI 基線。

**Primary Dependencies**: Fastify 5、better-sqlite3 12、React 19、Vite、既有 CSS、@googleapis/sheets。Google 歷史登入預計將 google-auth-library 列為 server 直接依賴以驗證 ID token；實作階段再鎖版本，不於本輪修改 package／lockfile。既有 package.json 與已安裝 Vite 的版本差異須在實作前核對，不能以本輪文件宣稱乾淨安裝成功。

**Storage**: SQLite WAL、單 writer Worker；雲端保留 `{path,exclusive}`。新增不可變 `006-classroom-enhancements.sql`，保留 001–004 checksum；草稿只存同瀏覽器 sessionStorage，不放憑證。

**Testing**: Vitest／jsdom、注入時鐘與可延遲假 Google、本地 HTTP 與既有 40／80 端負載；另有手機、投影、本人 Google、Azure 新版人工驗收。

**Target Platform**: Windows 本機雙入口；005 的 PUBLIC_ORIGIN HTTPS 同源部署。學生 LAN HTTP 可密碼作答；手機 Google 歷史登入需可達且已註冊的 HTTPS 回呼，同機瀏覽器可用 localhost 開發回呼。Desktop Sheets loopback 不借給手機當登入回呼。

**Project Type**: 現有 monorepo web application，不另建 Python 服務、不加入 Redis／多寫入者／WebSocket／AI 評分。

**Performance Goals**: 40 端三輪 p95≤2 秒；80 端 160 次／秒、兩輪各 60 秒，退載≤5秒；本地結果更新≤2秒、受控正常展示情境 95%≤5秒讀回（SC-007；量測與排除條件見 quickstart §8）。

**Constraints**: 每場≤500 題（2026-11-26 依 OpenSpec 對照改為≤100，遷移 010）、每單位≤20 小題、單答≤512 code points；題文／參考答案≤2000、選項2–8且每項≤200；組密碼6–64。私有自動判分不出學生／公用／歷史／ETag；外部 I/O 與密碼運算不佔 writer／搶答 FIFO。SQLite 部署維持單應用實例，不以加副本假裝支援橫向擴充。

**Scale/Scope**: 九故事、21 FR／9 SC；來源逐條對照見 [source-audit.md](source-audit.md)。不含聊天、複選、AI 簡答判分、跨裝置同步未送出草稿或參考答案覆蓋正式寫回。

## Constitution Check

| 原則／門檻 | 設計檢查 | 狀態 |
|---|---|---|
| I 可追溯與共同規則 | 1B／2B／3A 已記錄；006 新範圍共同啟用／交付確認獨立保留，不假稱兩組已確認 | 設計通過；共同啟用紀錄待後續任務 |
| II 角色與階段 | group secret、Google verified membership、已發布成績投影、老師專用進度；晚加入不重設資格／截止 | 通過 |
| III 雙分數與最低分 | 分項 ledger、固定資格快照、原序重算、pending 區別、單選隱藏判定 | 通過 |
| IV 原格安全 | display／formal 共用資源鎖、typed before／baseline、outbox、unknown 查核、不盲重送 | 通過 |
| V 可重現驗收 | 正常／邊界／並發／負載／真人證據分開，舊人工未完成保留 | 通過 |
| VI 圖表優先 | 三圖為設計藍圖，本輪同步 1.2.0 與技術邊界後重產 PNG | 通過 |
| 舊活動及雲端 | 無 rules 列走原路徑；不改舊 migration，保留 Web OAuth／Desktop Sheets／Secure cookie／exclusive | 通過 |

沒有未解技術選型或未獲理由的違憲設計，允許完成規劃。共同交付與人工門檻不是阻止寫計畫的假設性核准流程；實作任務須先記錄真實狀態，不得把文件通過當成功能完成。

## Project Structure

### Documentation (this feature)

```text
specs/006-classroom-enhancements/
  spec.md / source-audit.md / clarification-review.md
  plan.md / research.md / data-model.md / quickstart.md
  contracts/http.md
  checklists/requirements.md / validation.md
  tasks.md / acceptance.md（任務與驗收案例，完成狀態分開）
diagrams/classroom-enhancements-{components,classes,sequence}.{puml,png}
```

### Source Code (repository root，以下為預計實作路徑)

```text
apps/server/db/006-classroom-enhancements.sql
apps/server/src/db/{migrations,worker,writer}.ts
apps/server/src/activity/{rules,teaching-engine,teaching-snapshot,score-components,priority-snapshot}.ts
apps/server/src/activity/{engine,units,deadline-scheduler,results-resolver,views}.ts
apps/server/src/teaching/{questions,grading-batches,group-credentials}.ts
apps/server/src/identity/{oidc,identity-session,membership,history}.ts
apps/server/src/sheets/{display-outbox,write-coordinator,destination-lock}.ts
apps/server/src/sheets/{export-state,managed-export,export-route,web-oauth,oauth}.ts
apps/server/src/http/{teaching-routes,group-routes,identity-routes,history-routes,public-score-routes}.ts
apps/server/src/auth/{session,password}.ts / admission/{auth-limits,fifo}.ts
apps/server/src/main.ts（只組裝，保留 005）
apps/web/src/teacher/{QuestionEditor,ActivityRules,GradingBatch,ProgressFilter}.tsx
apps/web/src/student/{GroupAccess,QuestionAnswer,History}.tsx
apps/web/src/results/{ScoreBreakdown,PublicLeaderboard}.tsx
apps/web/src/api/{draft-store,identity}.ts
tests/fixtures/enhancements/ / tests/integration/*enhancements*.test.ts
tests/load/{run,classroom,overload}.ts / apps/web/src/*enhancements*.test.tsx
```

**Structure Decision**: 在原 monorepo 加入政策分派與可測服務，不複製一套後端。006 新 snapshot／ledger 接入既有結果介面；舊活動走舊 serializer 與操作，避免只檢查 bonus_profile 而誤套新規則。

## 新舊分派與組裝核對

| 入口／責任 | 無006規則列 | 有classroom-v1規則列 |
|---|---|---|
| create／join／group session | 原schema與原加入階段 | 明確建rules、組密碼／late join與guard版本；不得漏過DB trigger |
| submit／open／close／end／expire | 原engine／units | teaching-engine先分派；all結束關全部；排程器仍只有一個 |
| teacher／student view／history／public | 原serializer與result語義 | teaching-snapshot按私有／published分開、歷史關聯獨立驗權 |
| score／CSV／report／replay／formal export | 原ledger與正式resolver | 新分項ledger、同版本正式resolver；不與舊score_entry相加 |
| import／manual question | 原格對照與排序 | canonical question nullable mapping＋definition ordinal，沒有mapping不進外部計畫 |
| Sheet claim／recovery | 原結果語義，新增同目的地保護 | display／formal同coordinator，不得有漏接舊export_attempt的旁路 |
| 本機／雲端main | 保留005入口及既有授權 | 新服務掛相同app／queue／writer；cloud同instance路由只註冊一次 |

## Phase 0 — Research Decisions

研究代理分別唯讀核對身分／官方文件及 schema／寫回限制，決策收斂於 research.md：

1. `activity_rules.rules_version='classroom-v1'` 才啟用 006；保留 base／extended CHECK。
2. 新 migration 以受控重建解除 question 的格位 NOT NULL，允許真正無表題目；新 ordinal 不用假座標。保留舊主鍵、值、FK／trigger 與 checksum，套用前備份。
3. 以新 trigger 取代 one_open_unit 的無條件唯一索引；只有 006 all 能多開。原 group_create_in_prepare trigger 改成只有 006 可在 answer 插入組別；舊活動限制不變。
4. score_component_entry 有獨立 scoreRevision，別組改判也能移轉速度分。單一命令一次 resultRevision，批次目標全成全拒。
5. 私有與 published 結果分離；展示未關題時只按有效收件序，不用未公開單選原判跳過答案。
6. Google OIDC 與 Sheets scope／token 分離，驗證 sub／簽章／aud／iss／exp／nonce；callback 不依賴跨站不送出的 Strict 角色 cookie。
7. 展示以有界合併 outbox＋目的地保留／操作 lease 執行。所有活動的新寫回共用資源協調，原 verified_export 與 export_attempt 的 pending／unknown 亦設屏障。

## Phase 1 — Design

### 交易、計分與發布

所有生命週期／提交／改判／批次／復原／late join 的狀態變更經既有有界調度，writer 交易重驗 owner、session、組密碼版本及 expected revision。密碼 scrypt 在既有 AuthLimits 計算槽處理，交易前計算、交易內 CAS 重驗；拒絕洪水不能佔 SQLite writer。

命令先結構／授權驗證，再查同作用域 receipt，成功同摘要回原結果，不同意圖衝突；之後才驗當前 phase／deadline／versions。提交保留原 code-point trim 與 membership ordinal 摘要，每子題版本同交易增加。006 判定命令先更新所有目標，再對相關題遍歷全部組，求新押注與已確定速度分，對差額寫新帳本並加獨立 scoreRevision，原 judgment revision 不因他組改判而偽增。

單選提交只保存不可變原判，老師可看原判預覽；有效 judgment 保持 pending、兩項分數為0，關題才轉入有效判定與帳本；publicVersion 只因可公開結果改變而增加，不把隱藏 resultRevision 或全組 submissionRevision 洩漏給學生。關題時發布該單位並結算當前可確定速度分；關題後 pending 的後續改判再更新 published 結果。全題開放的其他未關單位仍隱藏。

### Sheet 協調

展示只在選取來源／文字／標記實際改變時更新 desiredRevision，不因每個後到答案都呼叫 Google。1 個外部工作執行、全域最多32個待處理活動，每活動每目的地只保留最新合併狀態；滿載標 blocked-capacity，掃描器再試，不丟失資料。相同分頁合併目標格寫入並讀回。

目的地 `(spreadsheetId,sheetId)` 在展示啟用至結束／停止並查證完成間保留；別場不得啟用展示或正式寫入。每個操作仍有 operationId／fence／60秒 lease、15秒續租、before／expected／mutationIssued。未知時目的地及操作屏障持久保留；外部請求不在 FIFO 或 DB 長交易中等待。006 的display鎖（含unknown）不阻止本地判分／批次／undo或收件，只更新新的期望展示並保留不可變舊plan；formal鎖維持409阻止改判，舊活動原鎖語義不變。新的期望展示可合併，沒有終止證據不能再發寫入。正式手動匯出先暫停／排空展示、核對最新版本再 claim，不能兩套協調器競寫。

### 歷史身分與瀏覽器

保留 role HttpOnly／SameSite=Strict cookies；新增歷史身分會話，不取代 teacher／group session。OIDC 發起意圖最多200、10分鐘、一次性 state＋nonce＋PKCE，另有短效 Lax callback cookie 綁定發起瀏覽器；callback 按 purpose 驗證：login 不要求 teacher／group session；teacher-link／group-bind 必須重驗 DB 原會話與必要密碼版本，全部意圖仍受瀏覽器世代／登出撤銷控制。老師首次 Google 連結必須已登入老師；學生綁組必須已驗證組密碼；持久membership有精確UUID，解除或同場多組查詢按該關聯驗權，不以活動ID含糊解除。只保存 Google sub 及關聯，不持久保存 Google token。學生只為查歷史可先個人 Google 登入再加入／綁組，不把 Google 帳號當作免密碼加入權。

## Implementation Sequence（供 tasks 分解）

1. 記錄 006 新共同規則確認與保留人工門檻；建立舊活動＋新活動隔離 fixture。
2. 遷移、備份／FK／trigger 回歸、政策分派與獨立題目排序；不先做 UI 繞過資料限制。
3. 分項帳本／解析器、pending／批次／復原與已發布投影，先鎖定圖片案例。
4. 首建密碼／晚加入／最低分與全題模式、全部 open units 到期處理。
5. 題目編輯／單選／題組、當題進度／排序、草稿／重連與公用頁。
6. OIDC／身分綁定／歷史範圍，完成本機與 HTTPS 入口測試。
7. 目的地協調／展示 outbox／正式寫回互斥／復原；假 Google 的延遲／失聯測試先於真人寫入。
8. 40／80 端混合負載、舊流程回歸、圖碼對照、真人 Google／手機／投影／雲端重啟驗收。

## Post-design Constitution Check

1.2.0 I–VI 全數設計通過，沒有以新展示繞過原格保護，也沒有把 Google 授權當組別資格。新規格已移除「尚須修憲」的過時敘述。三圖同步目的地保留、私有／發布投影及獨立分項帳本。2026-11-21 本輪再修正 U1／U2／U3／I1／U4，既有 T001–T090 同步但全部未完成；下一步重新 speckit-analyze。未實作、未跑新功能測試，不以先前 174 測試宣稱 006 完成。

## Complexity Tracking

無未獲理由的憲章違反。新增分項帳本是因舊 judgment revision 主鍵無法表達跨組速度分變動；目的地鎖／outbox 是為避免外部 I/O 阻塞及跨活動互寫；OIDC 是身分需求，不新增另一個通用登入平台。限制單實例與有界佇列，未加入不必要的分散式基礎設施。

## 2026-11-21 分析修正決策與追蹤

| 分析項 | 採用決策 | 同步工作與驗收 |
|---|---|---|
| U1 | 每題revision＋每分頁generation；immutable display_plan_item固定逐格版本及typed值，讀回逐題CAS；processed只代表舊G完成，不能代替最新synced | data-model §10、契約修正、三圖；T007/T064–071，AC-U1-01/02 |
| U2 | 按login／teacher-link／group-bind驗原會話；login允許無組身分，全部受browser世代及撤銷控制 | data-model §10矩陣；T073/T075–080，AC-U2-01/02 |
| U3 | 提交只存原判；close/end/expire原子套有效判定、重分與發布；一命令一resultRevision，重播不重算 | data-model §10狀態表；T015/T030/T032/T033/T036，AC-U3-01/02 |
| I1 | 全清單預設20、最大50，整數範圍與cursor作用域驗證 | 契約；T029/T031/T074/T078，AC-I1-01/02 |
| U4 | 規格／計畫／契約／指南統一5秒情境、計時點與排除條件 | SC-007、quickstart §8；T065/T071/T083–084，AC-U4-01/02 |

詳細設計以data-model §10為單一狀態／版本定義；驗收案例與實際結果分開記在acceptance.md。前後憲章1.2.0檢查I–VI及舊活動／本機雲端相容仍通過設計門檻；本輪不更改憲章、不宣告功能通過。T001、T087–090及既有004／005人工驗收保持原未完成狀態。
