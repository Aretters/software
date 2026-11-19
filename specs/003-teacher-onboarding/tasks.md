# Tasks — 003 老師身分與活動建立

**Input** [plan.md](plan.md)、[spec.md](spec.md)、[research.md](research.md)、[data-model.md](data-model.md)、[contracts/http.md](contracts/http.md)、[quickstart.md](quickstart.md)
**Date** 2026-11-19 | **Branch** master

依 US1、US2 分階段；規格 FR-010 與憲章要求每項正常及邊界測試，故包含自動化測試任務。所有任務目前未完成。路徑皆相對專案根目錄，新檔由對應任務建立。[P] 僅表示同階段、前置完成後不同檔案可並行，不代表跨階段跳過依賴。

## Phase 1 — Setup

- [X] T001 建立 specs/003-teacher-onboarding/acceptance.md，依 quickstart.md 列出 FR-001–010、SC-001–005 的資料、指令、預期與實際欄位；保留未執行狀態，列出另一組需確認的自助註冊、活動名稱、歸屬隔離與學生加入流程，與 002 未完成驗收分開追蹤。
- [X] T002 建立 tests/fixtures/teacher-onboarding/legacy-db.ts，產生隔離的核心 001 舊庫，含三階段活動、組別、答案、格位與老師/學生會話，提供安全的資料快照與清理；不讀寫正式資料庫或真實憑證。

## Phase 2 — Foundational

所有故事前先完成本階段；不改寫已使用的 apps/server/db/001-core.sql。

- [X] T003 在 tests/integration/onboarding-migrations.test.ts 先撰寫空庫、舊庫、重啟、checksum 不符、失敗回滾與獨立 migration 延後加入案例，驗證原答案、code、格位及學生會話不變，舊老師會話失效；使用 T002 fixture。
- [X] T004 在 apps/server/src/db/migrations.ts、apps/server/src/db/worker.ts 實作逐檔 registry，約束「id 主鍵、checksum、applied_at」「每個 migration 同交易套用並記錄，失敗回滾」，checksum 不同停止啟動；按未套用 ID 執行，不使用最大版本跳過後加入的獨立功能。
- [X] T005 在 apps/server/db/003-teacher-onboarding.sql 建立 Teacher、CreateOperation 與 activity/session 欄位；Teacher 約束「id UUID 主鍵」「username_normalized 為 ASCII 英數底線 3–32 字轉小寫，唯一」「username_display 保存合法顯示值」「credential_source 為 local 或 environment」「local 必有加鹽 password_hash，environment 不複製環境密碼雜湊到資料庫」「state 本期為 active；created_at 為伺服器時間」；session.teacher_id 與 owner_teacher_id 為外鍵，舊活動補「未命名活動」且 owner 暫空，新活動必有 owner；CreateOperation 約束「複合主鍵 teacher_id/request_id，request_id 為 UUID」，保存正規化 name、activity_id、created_at；003 僅依賴 001，執行 T003。
- [X] T006 在 apps/server/src/auth/validation.ts、apps/server/src/http/bootstrap.ts 建立共用輸入驗證及安全錯誤邊界，拒絕未知欄位與不合法 id/query，保留 4 KiB、Host/Origin 檢查；禁止 request body、密碼、hash、token、完整 OAuth URL 進入日誌或例外回應。

## Phase 3 — US1 建立老師身分（P1，MVP）

**Goal** 從首頁老師入口完成註冊，再登入取得自己的會話；學生端無註冊入口及 API。
**Independent Test** 用全新隔離庫註冊登入，刷新恢復，登出後重放失敗；錯誤及並發註冊不產生多餘帳號。不需要建立課堂活動即可驗證。

### Tests first

- [X] T007 [P] [US1] 在 tests/integration/teacher-registration.test.ts 撰寫 POST /teacher/register 契約，涵蓋姓名 1/40 與 0/41 字、帳號 3/32 與 2/33 字、密碼 8/128 與 7/129 字、Unicode 計數、控制字元、密碼不 trim、確認不符、大小寫重複及並發只一帳號；成功 201 且不發會話，無效 400、重複/保留帳號 409。（F-01；FR-001/002/003/009/010）
- [X] T008 [P] [US1] 在 tests/integration/teacher-session.test.ts 撰寫登入/登出/session 正常與邊界契約，核對 active 老師、token 輪替、8 小時到期、登出重放拒絕、學生入口拒絕；舊環境帳號只能合法登入後認領無主活動，新註冊者不能認領，未設定原帳密維持隔離。（F-01；FR-007/009/010）
- [X] T009 [P] [US1] 在 apps/web/src/teacher-auth.test.tsx 撰寫角色入口、註冊成功回登入、錯誤修正、送出中禁止重複、刷新恢復與登出清快取測試，驗證格式提示及密碼不進瀏覽器持久化。（F-01；FR-001/002/003/009/010）

### Implementation

- [X] T010 [US1] 在 apps/server/src/auth/teacher.ts 實作 Teacher 註冊與查詢，約束「display_name 去前後空白後 1–40 Unicode code points，拒絕控制字元」「local 密碼 8–128 Unicode code points，不 trim；確認密碼完全相同且不儲存」；使用 T005 帳號唯一限制原子處理競爭，保留環境帳號正規化名稱。（F-01；FR-002/003/009）
- [X] T011 [US1] 在 apps/server/src/auth/password.ts、apps/server/src/admission/auth-limits.ts 實作固定參數的隨機鹽非同步 scrypt 及固定時間比較；「註冊/登入每來源每分鐘最多 10 次，共用最多 2 個 KDF 計算、最多 8 個等待者，超出回 429 與 Retry-After」，不存在帳號亦採一致登入錯誤，運算不占 SQLite Worker。（F-01；FR-003/009）
- [X] T012 [US1] 在 apps/server/src/auth/session.ts、apps/server/src/auth/legacy-teacher.ts 實作 teacherId 綁定、active 檢查、8 小時有效期、登入輪替舊 token、登出失效；沿用 HttpOnly/SameSite=Strict/teacher Path cookie；原環境帳密登入時同交易建立 environment 老師並認領 owner 為空的舊活動，保留舊學生會話。（F-01；FR-007/009）
- [X] T013 [US1] 在 apps/server/src/http/teacher-auth-routes.ts、apps/server/src/http/prepare-routes.ts、apps/server/src/main.ts 接上 register/login/logout/session 契約；只掛老師入口，註冊不自動登入，400/401/409/429 回清楚訊息，移除舊登入路徑的繞過可能；執行 T007/T008。（F-01；FR-001/002/003/007）
- [X] T014 [US1] 在 apps/web/src/teacher/Auth.tsx、apps/web/src/main.tsx、apps/web/src/api/request.ts 整合登入/註冊切換與 session 恢復，明示格式、保留合法非機敏欄位、錯誤清密碼、註冊成功帶入帳號回登入；切帳號/登出清活動與答案快取，執行 T009。（F-01；FR-001/002/003/009）

**Checkpoint** US1 自動化與獨立入口測試通過後可展示帳號建立及登入；尚不宣稱完整課堂新流程已驗收。

## Phase 4 — US2 建立課堂活動（P1）

**Goal** 已登入老師建立具名活動及加入代碼，安全進入原有匯入流程，只能管理自己的活動。
**Independent Test** 使用已建立的兩個老師 fixture 與一學生，驗證建立、名稱邊界、十次防重及所有活動路由越權拒絕；測試不依賴 UI 註冊步驟，但正式整合依賴 US1。

### Tests first

- [X] T015 [P] [US2] 在 tests/integration/named-activities.test.ts 撰寫 GET/POST /teacher/activities 契約，包含名稱 1/80 字、空白/81 字/控制字元、非法 UUID、未知欄位、同操作十次並發只一活動、不同名稱同鍵 409、不同操作可同名、不同老師同鍵獨立與未登入/學生拒絕。（F-01/F-02；FR-004/005/006/010）
- [X] T016 [P] [US2] 在 tests/integration/activity-ownership.test.ts 建立所有老師路由矩陣，涵蓋列表/view/開始/結束/匯入/匯出/重試，兩老師交叉越權回 404，資料洩漏、變更及 Google 呼叫皆為 0；測試外部呼叫後提交前會話/階段變更。（F-01/F-03/F-05；FR-007/008/010）
- [X] T017 [P] [US2] 在 tests/integration/teacher-sheets-isolation.test.ts 用假 Google client 驗證 A/B token 隔離、CLI 不提供網頁授權、未授權不呼叫 Google、錯 state/PKCE/換老師 callback 拒絕、本人有效匯入與寫回正確目的地。（F-03；FR-007/008/009/010）
- [X] T018 [P] [US2] 在 apps/web/src/named-activities.test.tsx 撰寫活動名驗證、文字顯示、同 requestId 網路重試、改名新操作、成功才顯示代碼、列表選取及刷新恢復測試。（F-02；FR-004/005/006/010）

### Implementation

- [X] T019 [US2] 在 apps/server/src/activity/prepare.ts 實作具名建立及防重交易，約束「name，trim 後 1–80 Unicode code points，拒絕控制字元」「新活動 owner 必填且不接受客戶端指定」「重試相同 name 回原結果，不同 name 回 409；不同老師的相同 requestId 互不影響」；先完成 activity 和 CreateOperation 同交易才回成功，保持六位唯一 code 與 prepare 初始狀態。（F-02；FR-004/005/006）
- [X] T020 [US2] 在 apps/server/src/auth/activity-owner.ts、apps/server/src/activity/views.ts、apps/server/src/http/prepare-routes.ts 實作 owner 查詢、本人活動列表、建立 201/重播 200；401 未登入、404 他人活動，回傳只含授權資料，執行 T015。（F-01/F-02；FR-004/007）
- [X] T021 [US2] 在 apps/server/src/http/view-routes.ts、apps/server/src/http/live-routes.ts、apps/server/src/http/end-route.ts 及 apps/server/src/sheets/import-route.ts、apps/server/src/sheets/export-route.ts 全面套用 owner guard；外部 I/O 前及提交交易時再次核對身分、owner、phase、revision，保留既有階段及 FIFO 判定，執行 T016。（F-01/F-03/F-05；FR-007/008）
- [X] T022 [US2] 在 apps/server/src/sheets/teacher-clients.ts、apps/server/src/sheets/oauth.ts、apps/server/src/main.ts 依 teacherId 保存記憶體 OAuth/client，初始化及 callback 綁發起老師與一次性 state/PKCE；沿用 allowlist，CLI 與網頁授權分開，不回傳 token，執行 T017。（F-01/F-03；FR-007/008/009）
- [X] T023 [US2] 在 apps/web/src/teacher/Prepare.tsx、apps/web/src/teacher/Live.tsx、apps/web/src/teacher/Results.tsx、apps/web/src/api/useActivityView.ts 整合本人活動列表、name/requestId 建立、成功代碼與匯入下一步；刷新用 URL 活動識別加伺服器授權恢復，網路重試保留 UUID、改名換 UUID；名稱以文字顯示，執行 T018。（F-02/F-03/F-05；FR-004/005/006/007/008）
- [X] T024 [US2] 更新 tests/integration/prepare-flow.test.ts、tests/integration/prepare-auth.test.ts、tests/integration/live-flow.test.ts、tests/integration/end-results.test.ts、tests/integration/sheets-import.test.ts、tests/integration/sheets-export.test.ts 與 apps/web/src/api/fixtures.ts、apps/web/src/prepare.test.tsx，讓既有 fixture 綁定老師及具名操作，驗證未匯入不能開始、學生按代碼與組名加入、順位/同步/答案隔離不退步；若 002 已存在另跑其逐題案例，不代勾其任務。（F-01/F-02/F-03/F-05；FR-008/010）

**Checkpoint** US1 + US2 正常與邊界測試通過，具名建立、本人管理及 Sheets client 隔離完整接通。

## Phase 5 — Polish 與共同驗收

- [X] T025 在 tests/load/auth-overload.ts、tests/load/run.ts 加入認證突發與學生搶答並行測試，驗證來源/KDF/等待上限、429 後恢復、服務存活及已接受答案不遺失；重跑既有負載基線，記錄人數、速率、期間、延遲及結果於 specs/003-teacher-onboarding/acceptance.md。（F-01/F-05；FR-010）
- [X] T026 在 tests/integration/onboarding-secrets.test.ts 驗證正常與失敗請求、資料庫紀錄、JSON 回應與日誌中不存在測試明碼/確認密碼/token（會話 token 僅允許安全 Set-Cookie），查核授權錯誤不包含他人答案；執行 typecheck、test、test:integration、build、test:load，逐條記錄實際指令與通過/失敗/未執行原因於 specs/003-teacher-onboarding/acceptance.md。（F-01；FR-009/010）
- [ ] T027 依 specs/003-teacher-onboarding/quickstart.md 使用兩個老師設定檔與至少兩組學生驗收，含真實首頁註冊登入到匯入、開始、結束、本人 Google 授權測試表讀寫及還原，建立後 ≤2 秒連測 3 次；在 specs/003-teacher-onboarding/acceptance.md 記錄另一組確認狀態，需人工授權或未完成項目保持未驗收。（F-01/F-02/F-03/F-05；SC-001–005）
- [X] T028 核對 diagrams/teacher-onboarding-components.puml、diagrams/teacher-onboarding-classes.puml、diagrams/teacher-onboarding-sequence.puml 與最終程式責任/關聯/互動一致；如需更新則以 PlantUML CLI 重新產生同目錄 PNG，同步 specs/003-teacher-onboarding/plan.md、contracts/http.md、quickstart.md，將圖碼核對結果記入 acceptance.md。（F-01/F-02；FR-010）

## Dependencies & Execution Order

```text
T001 → T002 → T003 → T004 → T005 → T006
  → US1 測試 T007/T008/T009
  → T010 → T011 → T012 → T013 → T014
  → US2 測試 T015/T016/T017/T018
  → T019 → T020 → T021 → T022 → T023 → T024
  → T025 → T026 → T027 → T028
```

US1 與 US2 同為 P1，正式使用順序仍為老師身分先、活動建立後。US2 測試以已授權老師 fixture 獨立驗證，不必逐次操作註冊頁。T003、T007–009、T015–018 先建立有意義的失敗案例，再完成實作並驗證通過；無關環境錯誤不視為有效測試失敗。

## Parallel Examples

- US1 在 T006 後可同時編寫 T007 註冊契約、T008 會話契約、T009 畫面測試，檔案各自獨立；實作按 T010–014 順序整合。
- US2 在 US1 完成後可同時編寫 T015 建立契約、T016 owner 矩陣、T017 Google 隔離、T018 畫面測試；實作按 T019–024 順序整合。
- 同一 prepare-routes.ts、main.ts 或會話模組的修改不可同時覆寫；並行測試共用 fixture 時使用各自獨立資料庫。

## Implementation Strategy

先完成 Setup、Foundational、US1 作為 MVP，驗證註冊登入、學生入口拒絕及舊身分相容，再增量交付 US2。任一故事只有正常與邊界測試實際通過才勾選完成。完整交付還需 Phase 5、另一組共用規則確認與必要人工驗收；不以文件生成代表功能完成，不覆寫 001/002 未完成任務。

## Traceability

| 需求 | 任務 |
| --- | --- |
| FR-001–003 | T007、T009–014 |
| FR-004–006 | T015、T018–020、T023 |
| FR-007 | T008、T012、T013、T016、T020–022 |
| FR-008 | T017、T021–024 |
| FR-009 | T006–014、T017、T022、T026 |
| FR-010 | T003、T007–009、T015–018、T024–028 |
| SC-001 | T007–014、T027 |
| SC-002/003 | T015、T019、T027 |
| SC-004 | T016、T017、T021、T022、T027 |
| SC-005 | T027 |

任務總數 28，US1 8 項、US2 10 項，Setup 2 項、Foundational 4 項、Polish 4 項；可並行測試任務 7 項。

## 執行狀態（2026-11-19）

完成 27/28。T027 保留未完成，因真實 Google 授權、跨組確認、實體手機/雙學生人工驗收及實際瀏覽器畫面量測尚未完成。瀏覽器工具初始化失敗；已完成 React DOM 與實際 HTTP 的替代驗證，但不將它們冒充人工畫面驗收。詳見 acceptance.md。
