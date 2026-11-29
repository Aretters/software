# Tasks: 學習單題文匯入（012）

**依據** [規格](spec.md) · [計畫](plan.md) · [資料模型](data-model.md) · [匯入契約](contracts/sheet-import.md) · [驗證指南](quickstart.md)
**狀態** T001～T022 全部完成。T022 兩組共同確認、真實 Google 試算表及 Azure 驗收依本人回報完成（2026-11-29）。

## Phase 1: Setup

- [X] T001 [F-03] [F-04] 在 specs/012-sheet-question-text/acceptance.md 記錄現有單題、題組、標記版型及答案格基線、版次、判定欄名，以及共同確認和人工驗收狀態。以測試副本或 fixture 作業。

## Phase 2: Foundational

- [X] T002 [F-04] 在 tests/fixtures/sheet-question-text.ts 建立六題單題、共用題幹與獨立小題、標記式版型、舊表及內容變更 fixture，固定對照「題號、大題、小題、順序、原工作表識別、目標答案格、原格值。沿用既有合法性。」
- [X] T003 [F-04] 在 tests/integration/sheets-import.test.ts 固定題序、格位與既有寫回指紋基線，驗證標記優先序與合併格對照，作為新增題文解析前的回歸。

## Phase 3: US1 預覽與匯入題文（P1，MVP）

**獨立驗收**：本階段預覽單題與題組並核對文字及格位。T016／T017 完成後再驗收保存、編輯器讀回及學生階段可見性。

- [X] T004 [P] [US1] [F-03] [F-04] 在 tests/integration/sheets-import.test.ts 增加六題、題組合併格及標記版型的題文對應測試。覆蓋「明確歸屬的共用題幹與小題文字，合併後符合既有題文上限，保留內部換行。答案格、明示正解或參考答案區不作來源。」
- [X] T005 [P] [US1] [F-04] [F-10] 在 tests/integration/import-questions.test.ts 驗證第 2 版預覽零寫入、保存後題文逐題讀回、單位與小題順序唯一，以及學生只在原允許階段讀到題文。
- [X] T006 [P] [US1] [F-03] 在 apps/web/src/prepare.test.tsx 驗證預覽顯示題號、題文、答案格並在確認後更新清單，點「編輯 1」顯示正確內容。
- [X] T007 [US1] [F-04] 在 apps/server/src/sheets/import.ts 於既有定位後附加題文。主題幹、小題及合併格以唯一明確題文欄與歸屬為準。沿用 T004 逐字約束，題文資料不納入原格位指紋。
- [X] T008 [US1] [F-04] [F-10] 在 apps/server/src/sheets/import-route.ts 回傳預覽對照並準備未啟用的交易，於 T016 預覽驗證接好後才可保存第 2 版題目定義、單位及關聯。單位排序與小題排序各自在其範圍唯一。原讀取規則負責學生可見性。
- [X] T009 [US1] [F-03] 在 apps/web/src/teacher/Prepare.tsx 呈現純文字題文與格位，先顯示預覽，待 T017 接入安全確認後才更新既有題目清單供編輯。保留既有階段與登入錯誤提示。

## Phase 4: US2 舊表與來源不明（P1）

**獨立驗收**：缺題文、公式和歸屬不明的表仍可預覽並匯入合法格位。較早版次保留原匯入及題序，錯誤格位整批拒絕。

- [X] T010 [P] [US2] [F-04] 在 tests/integration/sheets-import.test.ts 驗證缺欄、空白、歧義、超限、重複欄標、單題與題組歸屬、公式或非文字、正解／答案格排除，並確認既有不合法格位仍整批拒絕。
- [X] T011 [P] [US2] [F-04] 在 tests/integration/import-questions.test.ts 驗證舊表六格匯入、第 2 版留空可補文，以及歷史活動沿用格位匯入且不升版。
- [X] T012 [US2] [F-04] 在 apps/server/src/sheets/import.ts 和 apps/server/src/sheets/import-route.ts 補齊狀態「已辨識、缺欄、空白、歧義或超限。後四種附原因並留空。」公式或非文字另附不支援原因。較早版次沿用格位匯入。
- [X] T013 [US2] [F-03] 在 apps/web/src/teacher/Prepare.tsx 逐題提示缺文原因、來源歧義與第 2 版支援範圍，讓老師可完成合法格位匯入並手動補文。

## Phase 5: US3 重新匯入與來源版本（P1）

**獨立驗收**：老師預覽後來源或活動改變時須重新預覽。已有題目時須明確同意取代。拒絕、取消及交易失敗均保留整批原資料。

- [X] T014 [P] [US3] [F-04] [F-13] 在 tests/integration/import-questions.test.ts 測新版缺少／造假／錯模式識別不回退、舊格位不儲存題文、取代清除題型與舊選項／正解／參考答案、預覽後改題文、換分頁、格位變動、活動改版、撤權、取消或缺少取代確認及交易回滾。正常確認後同批保存。
- [X] T015 [P] [US3] [F-03] [F-13] 在 apps/web/src/prepare.test.tsx 測來源更改提示重新預覽、取消取代零提交與再次確認沿用同一已核對來源。
- [X] T016 [US3] [F-04] [F-13] 在 apps/server/src/sheets/import-route.ts 區分 question-text 與 mapping-only，缺少或失效識別必須拒絕且不回退，完成 T008 交易接線。實作獨立預覽識別，「綁定活動版本、來源表與分頁、題數、排序、格位及題文結果。來源或活動改變則失效。」同時核對教師及活動範圍，重讀後比對再以既有交易保護保存。相容原格位匯入呼叫。
- [X] T017 [US3] [F-03] [F-13] 在 apps/web/src/teacher/Prepare.tsx 接上明確模式、預覽識別與取代清除範圍提示，完成 T009 保存後更新。來源變更、重新輸入或過期都要求重新預覽。取消保留原活動題目。

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T018 [F-04] [F-09] 在 tests/integration/bonus-writeback-http.test.ts 與 tests/integration/fallback-writeback.test.ts 驗證匯入含題文活動的正式答案僅寫回原格位、讀回保護及失敗鎖仍有效。驗證預覽／匯入本身零試算表寫入。
- [X] T019 [F-11] [F-14] 在 tests/load/enhancements-mixed.ts 納入一場準備中活動的學習單預覽及匯入與另一場作答並行的情境。使用假 Google，保留 40 端三輪及 80 端每秒 160 次兩輪各 60 秒，驗證收件順序、計分、明確拒絕及五秒恢復。
- [X] T020 [F-04] [F-14] 執行 specs/012-sheet-question-text/quickstart.md 的回歸指令及兩個負載情境，於 specs/012-sheet-question-text/acceptance.md 記錄實際命令與結果。
- [X] T021 [F-01] 核對 diagrams/sheet-question-components.puml、diagrams/sheet-question-classes.puml、diagrams/sheet-question-sequence.puml 與實作，若有差異同步更新與重產 PNG。
- [X] T022 [F-01] [F-04] 依 specs/012-sheet-question-text/quickstart.md 用真實 Google 測試副本確認欄名、舊表、題文與原格位，在 specs/012-sheet-question-text/acceptance.md 記錄兩組確認與 Azure 驗收。未執行保持待辦。

## Dependencies & Execution Order

T001 → T002 → T003 →（T004 ∥ T005 ∥ T006）→ T007 → T008 → T009 →（T010 ∥ T011）→ T012 → T013 →（T014 ∥ T015）→ T016 → T017 → T018 → T019 → T020 → T021 → T022。

## Parallel Examples

US1 可分開撰寫解析、匯入交易與老師介面測試。US2 可分開撰寫舊表解析與歷史版次回歸。US3 可同時撰寫來源變更交易測試及取代確認的畫面測試。共用檔案的後續實作按順序進行。

## Implementation Strategy

本機 MVP 先完成 US1 解析與預覽，保存須待 T016、T017 同步完成後才可交付。對外啟用前完成 US2 相容、US3 來源與取代保護及寫回驗證。FR-001～002 由 US1 驗證，FR-003 由 US2 驗證，FR-004 由 US3 驗證，FR-005 由 T004、T010、T018 驗證。

## Phase 7: Convergence

- [X] T023 在 apps/web/src/teacher/Prepare.tsx 預覽中，當整張表都沒有題文欄（所有題目狀態皆為 no-header）時，於表格上方顯示整表提示「此表未辨識到題文」，答案格仍照常列出可匯入，並在 apps/web/src/prepare.test.tsx 加測 per US2 邊界案例 / FR-001 (partial)
- [X] T024 在 apps/server/src/sheets/import-route.ts 讓缺欄、空白、歧義、超限與不支援的題目以空題文保存（目前存成一個空白字元 ' '），編輯器與學生端顯示為空白可補入，並在 tests/integration/sheets-question-text.test.ts 驗證 per FR-003 / US2「留空」 (contradicts)

## Phase 8: Convergence

- [X] T025 [F-04] 在 apps/server/src/sheets/import.ts 的 readQuestionText 中，對題文逐行去除首尾空白，並移除看不見的控制字元（不再以 NUL 字元整題拒絕，改為移除），並在 tests/integration/sheets-question-text.test.ts 增加含多行空白與控制字元的案例 per Clarifications Q2 / Edge Cases (partial)

## Phase 9: Convergence

- [X] T026 在 tests/integration/import-questions.test.ts 以題組範本（groupedTemplate）驗證確認匯入後每個題組只建立一個搶答單位、小題依序掛在該單位下、單題各自一個單位，且單位與小題順序在其範圍內唯一 per US1 邊界案例 / quickstart「整組仍為一個搶答單位」(partial)
- [X] T027 在 tests/integration/import-questions.test.ts 驗證老師預覽後、確認前登入狀態被撤銷（登出或失效）時，確認匯入被拒，題目、單位與答案格零變更，現有題目保留 per US3 / FR-004「權限失效」(partial)
- [X] T028 在 apps/web/src/teacher/Prepare.tsx 第 2 版（question-text）預覽的「已有 N 題」警告中，改為列出完整清除範圍（題文、題型、選項、正解、參考答案、舊搶答單位及逐題押注設定，新題為簡答），與取代確認視窗一致，並在 apps/web/src/prepare.test.tsx 加測 per contract I1 / FR-004 (partial)

## Phase 10: Convergence

- [X] T029 在 apps/web/src/teacher/Prepare.tsx 讓第 1 版（歷史）活動的學習單匯入區顯示提示「此活動沿用原格位匯入，不會帶入題文；題文請在題目編輯中補上」，第 2 版活動不顯示，並在 apps/web/src/prepare.test.tsx 加測 per spec 版次假設「其他歷史版次仍支援原格位匯入並提示」/ T013 (partial)
