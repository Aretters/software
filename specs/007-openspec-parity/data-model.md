# Data Model: 007 與 OpenSpec 組功能一致

遷移 `007-openspec-parity.sql` 只新增欄位、資料表與觸發器；001–006 已發布 SQL 不變。

## 擴充欄位

| 資料表 | 欄位 | 說明 |
|---|---|---|
| activity_rules | rules_edition INTEGER 1／2，預設 1 | 新建 006 活動寫入 2；開始後凍結 |
| activity_rules | priority_enabled INTEGER 0／1，預設 1 | 逐題模式保底開關 |
| activity_rules | sync_after_close INTEGER 0／1，預設 0 | 1＝關題後自動寫回（搭配 live_sheet_enabled=1） |
| activity_rules | previous_auto_match INTEGER 0／1，預設 0 | 全題前場於開始時依組名自動配對 |
| question_unit | wager_enabled INTEGER 0／1，預設 1 | 本單位是否押注；開始後凍結 |
| question_unit | deadline_at INTEGER NULL | 第 2 版逐題倒數的單位截止時刻 |
| question_definition | choice_mode TEXT 'single'／'multiple'，預設 'single' | kind='single-choice' 時區分單選與多選 |
| question_definition | sheet_use_reference INTEGER 0／1，預設 0 | 自動寫回時以老師答案覆寫 |

## 新資料表

- **question_correct_option**(activity_id, question_no, option_id) PK 三欄；FK → question_option。多選正解，準備中可改。
- **submission_option**(activity_id, group_id, question_no, option_id) PK 四欄；FK → submission、question_option。多選學生選項，不可變。
- **activity_chat_message**(activity_id, message_id PK, group_id, request_id, body 1–200 字, created_at)；UNIQUE(activity_id, group_id, request_id)。
- **activity_deletion**(activity_id PK, started_at)：刪除交易期間的標記，交易結束前刪除。

## 規則與不變量

- 第 2 版單位狀態：所有小題 correct → correct；任一 incorrect → incorrect；否則 pending。
- 單位分數只記在單位 ordinal 最小的小題（head），其他小題 wager_score=speed_score=0。
- 單位押注：單位內所有提交的 wager 相同；wager_enabled=0 時必須為 0。
- 多選：提交選項 1–8 個、不重複、皆屬於該題；判定為集合相等。answer_text 為依選項 ordinal 排序、以「、」連接的選項文字。
- 單位倒數：開題時 deadline_at = opened_at + duration_seconds×1000（只在第 2 版逐題模式且 duration_seconds 非 NULL）。
- 不可變紀錄（automatic_judgment、submission_choice、score_component_entry、unit_priority_*、score_entry、round_eligibility）的刪除保護、activity_rules 保留與題目凍結的刪除保護，在 activity_deletion 有該活動時放行。
