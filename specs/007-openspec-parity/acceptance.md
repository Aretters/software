# 007 驗收紀錄（第一階段）

比較依據：〈課堂搶答系統功能比較〉（Jiruiii/software_project 9a9f6f7 對 Aretters/software 5e1a333）。使用者 2026-11-25 指示「照另一組的功能做、保留我們有而對方沒有的功能」，並補充「介面不用完整照樣，確保功能相同即可」。因此黑板主題、音效與動畫不在範圍內。

## 功能對照

| 比較文件項目 | 本規格實作 | 證據 |
|---|---|---|
| 題組押注：整組一筆、全對加、任一錯扣 | 第 2 版整單位計分 | parity-unit-scoring（−3 分例子、改判、待確認） |
| 題組得主與搶答分：整組一個得主、全對前三組 4／2／1 | 單位得主套用所有小題 | parity-unit-scoring |
| 題型：多選 | multiple-choice，集合完全相同才對 | parity-question-types、parity-view |
| 逐題保底可取消 | priority_enabled | parity-question-types |
| 全題跨場保底自動配對 | previous_auto_match，依組名配對 | parity-question-types |
| 逐題每題重新計時 | 單位截止與 expire-unit | parity-classroom-tools（含競爭）、本機實測 |
| 本場前五名 | top-five | parity-classroom-tools、本機實測 |
| 學生聊天頻道，結束清除 | activity_chat_message | parity-classroom-tools、本機實測 |
| Sheets 關題後自動寫回、老師答案覆寫 | sync_after_close、sheet_use_reference | parity-classroom-tools |
| 刪除活動 | activity-delete（輸入名稱確認） | parity-classroom-tools、parity-view、本機實測 |
| 押注可逐題關閉 | wager_enabled | parity-question-types、parity-view |
| 開題後秒數 | progress 的 elapsedMs | 本機實測（18.965 秒） |
| 關題後公布參考答案 | 第 2 版學生題目清單 | parity-classroom-tools |
| 帳號、課程、助教、課程排行 | 第二階段（規格 008） | 尚未實作 |

保留（對方沒有）：作答中即時展示、組密碼、Google 歷史、可重新整理後復原的批次批改、倍速回放、網頁手動建立題組、全題模式單獨關題、恢復待判定。第 1 版活動行為不變，既有測試全數通過。

## 實際命令（Node v24.22.3，2026-11-25）

| 命令 | 結果 |
|---|---|
| `npm run typecheck` | 通過 |
| `node node_modules/vitest/vitest.mjs run` | 129 個檔、344 項通過 |
| `npm run build` | 通過 |
| PlantUML 1.2026.10 轉 `diagrams/openspec-parity-*.puml` | 三張 PNG 產生並目視檢查 |

## 本機實機檢查（127.0.0.1:4183／4184）

1. 老師建立第 2 版活動，題目為題組 1（1）多選、1（2）簡答，另有第 2 題；設定每題 90 秒。準備頁可見保底開關、試算表同步方式與逐題押注設定。
2. 學生加入後，畫面有「本題剩餘」倒數、多選勾選框、單一「本題組下注」、前五名與聊天頻道。送出題組、在頻道發言皆成功。
3. 老師進度表顯示「開題後秒數」。倒數到期後，伺服器排程自動關閉第 1 題；多選自動判對，簡答判對後該組得押注 2＋搶答 4＝6 分，兩個小題的得主相同。
4. 結束活動後，在確認框輸入活動名稱，永久刪除成功。

## 未完成

- T029 人工驗收：線上 1 位老師＋2 組不同裝置走完第 2 版流程（需真人）。
- 兩組共同確認：本規格依比較文件對齊 OpenSpec 組，仍需兩組確認後才能標示為共同交付。

## 2026-11-25 跟進：題組判錯時的試算表遞補（OpenSpec 組 f336010）

OpenSpec 組將題組寫回改為「整份提交遞補」：任一小題被判錯就排除該組整份提交，所有小題一起換成下一份沒有判錯小題的提交；沒有合格提交時整組還原；撤銷時依原收件順序重選。本系統第 2 版 `display-outbox.ts` 同步改為以題組為單位選候選（第 1 版仍逐小題）。

| 證據 | 結果 |
|---|---|
| `parity-classroom-tools.test.ts`「question group Sheets sync follows whole submissions…」 | 甲組 1（1）判錯 → 兩格都改乙組；乙組 1（2）批次判錯 → 兩格還原；撤銷批次 → 兩格回到乙組；甲組改判正確 → 兩格回到甲組 |
| 全套 | 129 個檔、345 項通過；typecheck 通過 |
