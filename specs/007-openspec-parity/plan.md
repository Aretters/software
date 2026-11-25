# Implementation Plan: 與 OpenSpec 組功能一致（第一階段）

**Branch**: `007-openspec-parity` | **Date**: 2026-11-25 | **Spec**: [spec.md](spec.md)

## Summary

在既有 006 教室規則上新增「規則第 2 版」，讓題組計分、題型、開關、倒數、排行、聊天、試算表寫回與刪除活動與 OpenSpec 組一致；第 1 版活動與 004／005 流程不變。以三張 PlantUML 圖（`diagrams/openspec-parity-*.puml`）作為主要藍圖。

## Technical Context

- 語言／執行環境：TypeScript，Node 24（type stripping），Fastify 5；前端 React 19 + Vite。
- 儲存：better-sqlite3，單一 writer worker；新增遷移 `apps/server/db/007-openspec-parity.sql`（只新增欄位與資料表，不改寫已發布 SQL，checksum 機制不變）。
- 測試：Vitest（單元、整合、jsdom 畫面）；既有 125 檔、325 項須持續通過。
- 限制：免付費（Azure F1）；不引入新外部服務；密碼與憑證只來自環境。

## Constitution Check

| 原則 | 本計畫處理 |
|---|---|
| I 核心一致可追溯 | 目的即為兩組功能一致；需求標註 E／F 編號 |
| II 角色權限與階段 | 新路由皆驗證老師擁有者或本組學生；刪除限擁有者；聊天限作答階段 |
| III 伺服器判定 | 題組狀態、多選判定、速度名次與倒數皆由伺服器計算 |
| IV Guided Notes 往返 | 自動寫回沿用既有格位、讀回、未知保護與目的地保留 |
| V 可重現驗收 | 每項新規則有正常與邊界測試；人工驗收另列 |
| VI 圖表優先 | 三張 007 圖先於實作完成並轉 PNG，實作後核對 |

新規則只對新建立的第 2 版活動生效（明確啟用），不追溯既有活動。

## Design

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

## Project Structure

```
apps/server/db/007-openspec-parity.sql
apps/server/src/activity/{score-components,teaching-submit,teaching-lifecycle,priority-snapshot,policy,results-resolver,teaching-snapshot,teaching-query,activity-delete,chat}.ts
apps/server/src/teaching/questions.ts
apps/server/src/sheets/display-outbox.ts
apps/server/src/activity/deadline-scheduler.ts
apps/server/src/http/teaching-routes.ts
apps/web/src/student/{QuestionAnswer,Chat,TopFive}.tsx
apps/web/src/teacher/{QuestionEditor,ActivityRules,ScoringControls,Prepare}.tsx
tests/integration/parity-*.test.ts, apps/web/src/parity-*.test.tsx
diagrams/openspec-parity-{components,classes,sequence}.puml/.png
```

## Phase 2（規格 008）

帳號與課程（學生 Google 登入加入課程小組、管理員授予教師資格、助教共同批改、課程累計排行、退組與找回組名、刪除課程）另立規格 008，於第一階段合併後進行。
