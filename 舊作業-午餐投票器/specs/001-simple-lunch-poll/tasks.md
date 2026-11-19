# Tasks: 簡易小投票器

**Input**: Design documents from `specs/001-simple-lunch-poll/`

**Prerequisites**: [plan.md](plan.md)、[spec.md](spec.md)、[research.md](research.md)、
[data-model.md](data-model.md)、[UI contract](contracts/ui-contract.md)、[quickstart.md](quickstart.md)。

**Tests**: 依 FR-009 與憲章，正常與邊界自動化測試為必要工作，使用 Vitest。
測試先寫，確認失敗原因為尚未實作的行為，再完成實作與驗證，不將環境錯誤當作有效失敗證據。

**Organization**: 依故事分階段；共同驗證為前置基礎。任務狀態以核取標記及 quickstart.md 的實際驗證紀錄為準。

## Format: `[ID] [P?] [Story] Description`

- [P] 表示同批工作可在不同檔案平行執行；各批前置條件見 Dependencies。
- [US1] 為選擇午餐並查看票數；[US2] 為修正未選擇或不合法的投票。
- 只有使用者故事階段的任務帶故事標籤；路徑均相對於儲存庫根目錄。

## Path Conventions

根目錄為單一 Vite React 專案，程式與測試位於 src/，不建立後端、資料庫或持久儲存。
不以整個範本覆蓋現有 .specify/、.agents/ 或 specs/；僅新增所需應用檔案。

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 建立指定技術與可重現的開發指令。

- [X] T001 建立根目錄 package.json、package-lock.json，加入 TypeScript、React、React DOM、Vite、React 外掛、Tailwind CSS 4 與 @tailwindcss/vite，以及 Vitest、jsdom、React Testing Library、user-event、jest-dom 與必要型別套件；使用 Node >=22.12 的受支援 LTS，鎖定相容穩定版，不使用 --force 或 --legacy-peer-deps，提供 dev、test=vitest、typecheck、build、preview scripts，typecheck 採 tsc -b --noEmit 並讓 build 先通過型別檢查。
- [X] T002 [P] 建立 tsconfig.json、tsconfig.app.json、tsconfig.node.json，啟用 strict、React JSX、Vite 相容模組設定及測試型別，確保 src/ 與 vite.config.ts 均被型別檢查且 project references 支援 T001 的 noEmit 指令。
- [X] T003 [P] 建立 vite.config.ts，整合 React、@tailwindcss/vite 與 Vitest，指定 jsdom、src/test/setup.ts 及 src/**/*.test.ts、src/**/*.test.tsx 測試探索規則。
- [X] T004 [P] 建立 .gitignore，排除 node_modules/、dist/、coverage/、TypeScript 建置快取與實際 .env 設定檔，僅允許非機敏 .env.example；本功能不建立實際環境設定或機敏值。

**Checkpoint**: 相依套件與 scripts 可用，設定檔無互相矛盾的版本或模組選項。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 所有故事共用的狀態契約、驗證及測試環境。

- [X] T005 建立 src/poll.ts 的固定問題、選項型別、PollState 與初始狀態工廠；遵守「id 為 bento 或 noodles；label 分別為便當、麵」、「counts：bento 與 noodles 各一個非負安全整數，初始為 0。」、「selection：bento、noodles 或 null；初始 null，成功投票後保留選項。」、「error：null 或 missing-selection、invalid-selection、vote-failed，對應 UI 契約的固定訊息。」與「hasVoted：初始 false；第一次成功送出變 true，決定結果區是否顯示。」；每個 App 實例建立新的 counts 物件。
- [X] T006 [P] 建立 src/test/setup.ts，註冊 jest-dom 的 Vitest matchers 及每個測試後的 React Testing Library cleanup，避免 DOM 與測試狀態洩漏。
- [X] T007 在 src/poll.test.ts 先加入合法與缺漏／非法輸入測試，再於 src/poll.ts 實作 unknown 輸入驗證及固定錯誤訊息映射；逐字落實「null、undefined、空字串與全空白字串歸為 missing-selection。」及「只有精確的字串 bento 或 noodles 合法；其他字串、數字、物件、陣列（包括單元素陣列）」與「及布林值均歸為 invalid-selection，不自動轉型或修正非空字串。」；驗證錯誤不得回顯原始輸入。

**Checkpoint**: T001–T007 全部完成，初始狀態與輸入驗證測試通過，才能開始故事實作。

---

## Phase 3: User Story 1 - 選擇午餐並查看票數 (Priority: P1) 🎯 MVP

**Goal**: 固定午餐題目、單選投票、立即看到兩項結果，重新整理歸零且頁面獨立。

**Independent Test**: 新頁面無預選、結果隱藏；依序便當→麵→便當得到 2:1，
改選不計票、零票項不省略，重新掛載歸零且第二個實例不影響第一個。

### Tests for User Story 1

- [X] T008 [P] [US1] 擴充 src/poll.test.ts，先加入單次只加一票、兩個選項各自加票、2:1 序列、原狀態不變與不同初始狀態物件互不影響的測試；包含第一票後另一項仍為 0 的邊界案例，測試先於 T010。
- [X] T009 [P] [US1] 建立 src/App.test.tsx，依 contracts/ui-contract.md 驗證問題與兩個 radio、無預選、初始結果隱藏、互斥切換且不計票、成功後雙項票數與零票可見、保留選項、連續送出不遺失更新；加入卸載再掛載歸零與兩個實例獨立案例，以 user-event、角色與標籤操作，測試先於 T011。

### Implementation for User Story 1

- [X] T010 [US1] 在 src/poll.ts 實作純計票轉移，先呼叫 T007 驗證，再以新 counts 物件只加所選一票、清除錯誤並設 hasVoted=true；驗證失敗只更新 error 且不更動 counts、selection、hasVoted，符合「先完成驗證與新票數計算，再一次提交狀態；不先修改原 counts。」；不保存個別投票紀錄或身分。
- [X] T011 [US1] 在 src/App.tsx 建立原生 form、fieldset/legend、同名且有 label 的 radio 與「投票」按鈕，使用 useState 工廠及 functional updater 接合 src/poll.ts，允許未選送出並呈現固定錯誤；成功後以 aria-live="polite" 顯示「目前票數」與「便當：N 票」、「麵：N 票」，保留選取，計票不放在 render 或 Effect，不讀寫任何儲存或遠端服務。
- [X] T012 [P] [US1] 建立 src/index.css，以 @import "tailwindcss" 匯入 Tailwind，建立基礎字型與頁面樣式，為 src/App.tsx 的單頁配置預留清楚的可讀層次，不引入外部字型或圖片請求。
- [X] T013 [US1] 建立 index.html 與 src/main.tsx，設定 zh-Hant、viewport、頁面標題與 React 掛載點，匯入 src/index.css 並掛載 App，確認重新載入從初始狀態開始，無模組層可變共用票數。
- [X] T014 [US1] 執行 npm run test -- --run src/poll.test.ts src/App.test.tsx 與 npm run typecheck，修正 src/poll.ts、src/App.tsx 或對應測試中的問題，確認 T008–T009 正常及邊界案例通過且初版不接受非法投票，於 specs/001-simple-lunch-poll/quickstart.md 記錄本階段實際結果。

**Checkpoint**: US1 可獨立展示與測試；基本拒絕輸入已存在，但完整專題完成仍須完成 US2。

---

## Phase 4: User Story 2 - 修正未選擇或不合法的投票 (Priority: P1)

**Goal**: 無效送出顯示精確訊息、票數完全不變，修正後可成功投票；計算失敗不部分計票。

**Independent Test**: 在 0:0 與 2:1 狀態測試空送出與非法資料，確認兩項票數不變；
修正後合法投麵只加一票且清除錯誤；安全整數上限失敗維持原票數。

### Tests for User Story 2

- [X] T015 [P] [US2] 擴充 src/poll.test.ts，涵蓋 0:0 與 2:1 下缺漏、空白、未知選項、數字、物件、布林、空陣列、單項及多項陣列的拒絕，確認正確 error 且原 counts、selection、hasVoted 不變；另測合法投票清除錯誤、Number.MAX_SAFE_INTEGER 拒絕加一及不產生第三個計數欄位，測試先於 T017。
- [X] T016 [P] [US2] 擴充 src/App.test.tsx，以未選送出→精確錯誤→選麵→成功清錯的正常恢復路徑，搭配有票時缺少選項、非法值與計票失敗的邊界情境，驗證 role="alert"、群組錯誤關聯與舊結果保留；可在測試中隔離 mock src/poll.ts 的失敗輸出來驗證無法由一般 UI 直接製造的狀態，避免新增產品測試入口，測試先於 T018。

### Implementation for User Story 2

- [X] T017 [US2] 在 src/poll.ts 補齊計算失敗與安全整數上限保護，落實「error=vote-failed，所有票數保持原值」，確保缺漏與非法選項分別回傳「請先選擇一個午餐選項再投票。」與「投票選項無效，請只選擇便當或麵其中一項。」；失敗只更新錯誤、成功才一次提交新票數，不輸出原始輸入或例外至 log。
- [X] T018 [US2] 在 src/App.tsx 補齊錯誤契約：以 role="alert" 顯示表單附近訊息、與 fieldset 建立 aria-describedby 關聯，不能被瀏覽器原生 required 提示攔截；失敗保留原結果且不顯示成功，vote-failed 顯示「投票未完成，請稍後再試。」，下次成功清除錯誤並可繼續投票。
- [X] T019 [US2] 在 src/App.tsx 加入 Tailwind 錯誤、焦點與選取樣式，確保訊息可讀且不僅靠顏色傳達、鍵盤焦點可見，窄螢幕仍能閱讀完整問題、兩項結果及錯誤提示。
- [X] T020 [US2] 執行 npm run test -- --run src/poll.test.ts src/App.test.tsx 與 npm run typecheck，修正 src/poll.ts、src/App.tsx 與測試中的違規，確認 T015–T016 的正常恢復與所有拒絕案例通過，於 specs/001-simple-lunch-poll/quickstart.md 記錄實際結果及未執行項目。

**Checkpoint**: 兩個 P1 故事完整可用；所有無效輸入維持原票數且能恢復。

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 確認可重現建置、安全與真實瀏覽器驗收，提供完整證據。

- [X] T021 檢查 src/、index.html、vite.config.ts、package.json、.gitignore 與應用建置輸出未包含機敏值、完整輸入／環境 log、非必要網路請求或持久儲存；本功能不需要任何機密且不得使用 VITE_* 放秘密，在 specs/001-simple-lunch-poll/quickstart.md 記錄安全檢查範圍及結果。
- [X] T022 依 package-lock.json 執行 npm ci、npm run test -- --run、npm run typecheck、npm run build，修正失敗後只重跑受影響檢查並完成必要驗證，在 specs/001-simple-lunch-poll/quickstart.md 記錄實際完整命令、exit code、測試通過／失敗／跳過數量及正常與邊界覆蓋。
- [X] T023 依 specs/001-simple-lunch-poll/quickstart.md 啟動 npm run dev -- --host 127.0.0.1 與 npm run preview -- --host 127.0.0.1，於真實瀏覽器驗收未選送出、2:1 累計、保留選項、重整歸零、獨立頁面與鍵盤操作，量測成功送出到雙項結果可見 <=1 秒，將環境、觀察與未執行原因記錄於同一文件，不能用 jsdom 代稱瀏覽器驗收。
- [X] T024 更新 specs/001-simple-lunch-poll/quickstart.md，移除已過期的「尚無 package.json／指令未執行」敘述，彙整 T021–T023 的實際結果與限制；對照 spec.md 的 FR-001–FR-010、SC-001–SC-005 及憲章完成門檻，必要測試未通過不得宣告完成，最後向使用者回報指令及結果。

---

## Dependencies & Execution Order

### Phase Dependencies

```text
Setup T001 → (T002 ∥ T003 ∥ T004)
    ↓
Foundation (T005 ∥ T006) → T007
    ↓
US1 (T008 ∥ T009) → T010 → T011 → T013 → T014
                                  ↑
                                 T012
    ↓
US2 (T015 ∥ T016) → T017 → T018 → T019 → T020
    ↓
Polish T021 原始碼檢查 → T022 建置 → T021 建置輸出複查 → T023 → T024
```

T012 可在 US1 測試編寫期間平行進行，T013 須等待 T011 與 T012。
箭頭表示完成依賴，∥ 表示不同檔案可同批處理。

### User Story Dependencies

- US1 依賴 Foundation；不依賴其他故事，包含基本拒絕輸入以維持資料正確。
- US2 重用 US1 表單與計票函式，所以安排於 T014 後；驗收情境可各自重建初始狀態獨立測試。
- 兩個故事同為 P1，US1 是先展示的最小增量；完整需求完成須包含 US2。
- US1 與 US2 共用 src/poll.ts、src/App.tsx 及相同測試檔，不安排跨故事同時編輯。

### Within Each User Story

先編寫契約與行為測試並確認預期失敗，再完成純邏輯、UI 與整合；各故事通過才前進。
未知輸入驗證屬 Foundation；錯誤語意與恢復在 US2 完整驗收。
不建立不適用的 API、認證、遷移或服務層任務。

### Parallel Opportunities

- T001 完成後：T002、T003、T004 分別處理不同設定檔。
- Setup 完成後：T005 的模型與 T006 的測試 setup 可並行。
- Foundation 完成後：T008、T009 與 T012 分別編輯不同檔案。
- US1 完成後：T015、T016 可並行；後續實作依序進行以免同檔案衝突。
- [P] 僅表示在上述依賴就緒的批次中可並行，不表示可以忽略前置階段。

---

## Parallel Example: User Story 1

```text
前置：T001–T007 完成。
工作 A：T008，在 src/poll.test.ts 編寫計票正常與零票邊界測試。
工作 B：T009，在 src/App.test.tsx 編寫 UI 契約與生命週期測試。
工作 C：T012，在 src/index.css 建立 Tailwind 入口及基礎樣式。
整合：測試確認缺少行為後，依序執行 T010、T011、T013、T014。
```

## Parallel Example: User Story 2

```text
前置：T014 完成。
工作 A：T015，在 src/poll.test.ts 編寫拒絕、恢復與安全整數邊界測試。
工作 B：T016，在 src/App.test.tsx 編寫精確錯誤文字、無副作用與清錯測試。
整合：依序執行 T017–T020，不同人不平行修改同一 App.tsx 或 poll.ts。
```

---

## Implementation Strategy

### MVP First (User Story 1)

先完成 T001–T014：可單選投票、立即查看雙項結果，重載歸零且基本無效輸入不計票。
此增量可展示，但不能取代完整的 US2 錯誤與恢復驗收。

### Incremental Delivery

1. Setup 與 Foundation 建立依賴、測試環境及共用驗證。
2. US1 完成正常投票與生命週期，執行獨立驗收。
3. US2 補齊錯誤、原子性與恢復，重新確認 US1 無退步。
4. 執行安全、全套測試、型別、建置及瀏覽器驗收，回報可重現證據。

### Parallel Team Strategy

如後續安排多人，僅採用上方不同檔案批次；故事實作依序整合。
本清單本身不啟動子代理或執行應用實作。

## Notes

- 任務只有在相應實作與驗證完成後才能勾選，不將設計檢查視為功能測試通過。
- FR-001–002：T009、T011、T013；FR-003：T007、T010、T015、T017。
- FR-004–005：T008–T011、T014；FR-006–007：T015–T020。
- FR-008：T004、T017、T021；FR-009：T007–T009、T014–T016、T020、T022–T024。
- FR-010：T005、T009、T013、T023；SC-001–005：T014、T020、T022–T024。
- 任何工具或環境限制導致未執行驗證，須保留相關任務未完成並說明，不虛報通過。






## Phase 6: Convergence



- [X] T025 補做真實窄螢幕驗收：在正式建置頁面以實際生效的 390×844（或同等手機寬度）檢查 src/App.tsx、src/index.css 的完整問題、兩個選項、零票與非零票結果及錯誤訊息可讀、無水平溢出、操作可用；先讀取實際 viewport 尺寸確認覆寫生效，必要時修正樣式並重跑受影響測試，於 specs/001-simple-lunch-poll/quickstart.md 記錄尺寸、結果與截圖；若仍受工具限制，保留本任務未完成並說明，不能以桌面或 jsdom 代替，per T019; plan: Target Platform (partial)

