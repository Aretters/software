# Implementation Plan: 簡易小投票器

**Branch**: `master` | **Date**: 2026-10-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-simple-lunch-poll/spec.md`

setup-plan 回報的功能識別為 001-simple-lunch-poll；git 實際分支為 master，未建立新分支。

## Summary

以 TypeScript、React、Vite 與 Tailwind CSS 建立單頁午餐投票器。
固定便當與麵兩項單選，合法送出才增加一票並立即顯示結果；非法輸入提供指定訊息且不計票。
票數僅存 React 記憶體，頁面重載歸零且各頁面獨立。以 Vitest 驗證純計票邏輯與畫面互動。
本階段只產生研究與設計文件，應用程式與測試於後續任務階段建立。

## Technical Context

**Language/Version**: TypeScript strict；採實作當時與 react-ts 範本相容的穩定版，Node.js >=22.12 LTS。

**Primary Dependencies**: React、React DOM、Vite、@vitejs/plugin-react、Tailwind CSS 4、@tailwindcss/vite；
確切相容穩定版於實作時寫入 package.json 與 package-lock.json。

**Storage**: 僅 React 記憶體，不使用 localStorage、sessionStorage、cookie、資料庫或網路儲存。

**Testing**: Vitest、jsdom、React Testing Library、user-event、jest-dom；另執行 tsc 型別檢查與 Vite build。

**Target Platform**: 現代桌面與行動瀏覽器；主要驗收於專題展示的桌面瀏覽器。

**Project Type**: 純前端單頁 web application，無 HTTP API 或外部服務。

**Performance Goals**: 成功送出至顯示兩項更新結果不超過 1 秒；以一般展示環境驗收。

**Constraints**: 固定問題與兩個選項；一送出一票、允許重複送出、無登入；無秘密注入客戶端或 log。

**Scale/Scope**: 一頁、一題、兩個選項，各頁面實例獨立；不設多人共享或併發服務需求。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 憲章原則 | 設計與驗證證據 | Phase 0 | Phase 1 |
| --- | --- | --- | --- |
| I. 輸入驗證 | unknown 邊界驗證精確單一合法值，先驗證後計票；data-model.md | PASS | PASS |
| II. 清楚錯誤 | UI 契約列精確文字，含錯誤恢復與零副作用測試 | PASS | PASS |
| III. 機敏資料 | 不需要秘密、無請求 log；禁止 VITE_* 放秘密，環境檔須排除版控 | PASS | PASS |
| IV. 最低測試覆蓋 | 邏輯與元件均有正常及邊界測試；重載與獨立實例驗收 | PASS | PASS |
| V. 測試回報 | quickstart 列執行指令、預期結果與回報格式，不能把規劃寫成通過 | PASS | PASS |

前置檢查與設計後複查均無違規；沒有需豁免的要求。
實作完成仍須以實際測試與安全審查證據確認，PASS 僅表示本設計符合憲章。

## Project Structure

### Documentation (this feature)

```text
specs/001-simple-lunch-poll/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── ui-contract.md
└── checklists/
    └── requirements.md
```

tasks.md 由後續 $speckit-tasks 產生。

### Source Code (repository root)

以下為預計實作結構，本階段不建立應用程式檔案。

```text
index.html
package.json
package-lock.json
tsconfig.json
tsconfig.app.json
tsconfig.node.json
vite.config.ts
.gitignore
src/
├── main.tsx
├── App.tsx
├── App.test.tsx
├── index.css
├── poll.ts
├── poll.test.ts
└── test/
    └── setup.ts
```

**Structure Decision**: 根目錄單一 Vite 專案。App.tsx 負責表單、狀態與結果呈現；
poll.ts 負責固定選項、初始狀態、unknown 驗證與無副作用計票轉移。
不引入服務層、路由或全域狀態套件。vite.config.ts 包含 React、Tailwind 外掛與 Vitest 設定。

## Complexity Tracking

無憲章違規，不需要複雜度例外。
