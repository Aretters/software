# HTTP Contract: 007 新增與變更

所有指令沿用 `{requestId, expectedRevision, ...}` 信封、同一 FIFO 與 operation receipt；錯誤格式 `{code,message,requestId}`。

## 老師

| 方法與路徑 | 內容 | 說明 |
|---|---|---|
| PUT `/teacher/activities/:id/rules` | 新增 `priorityEnabled`、`syncAfterClose`、`previousAutoMatch` | 準備中；`previousAutoMatch=true` 時可不送 `groupMappings` |
| POST／PUT `/teacher/activities/:id/questions[/:questionNo]` | `kind` 可為 `multiple-choice`，`correctOptionIds: string[]` | 單選仍用 `correctOptionId` |
| PUT `/teacher/activities/:id/units/:unitId/wager` | `{wagerEnabled: boolean}` | 準備中；開始後 409 WRONG_PHASE |
| PUT `/teacher/activities/:id/questions/:questionNo/sheet-reference` | `{useReference: boolean}` | 該題已關閉；需非空參考答案才能啟用 |
| DELETE `/teacher/activities/:id` | `{requestId, confirmName}` | `confirmName` 必須等於活動名稱；寫回待查核時 409 EXPORT_IN_PROGRESS |
| GET `/teacher/activities/:id/top-five` | — | `{publicVersion, provisional, rows:[{rank,groupName,totalScore}]}` |

## 學生

| 方法與路徑 | 內容 | 說明 |
|---|---|---|
| POST `/student/activities/:id/batches` | 第 2 版：同單位各答案 `wager` 相同；多選用 `optionIds: string[]` | 不一致 400 INVALID_BATCH |
| GET `/student/activities/:id/top-five` | — | 同老師 |
| GET `/student/activities/:id/chat` | `?after=<messageId>` 可選 | `{open, messages:[{messageId,groupName,body,createdAt}]}` |
| POST `/student/activities/:id/chat` | `{requestId, body}` | 作答階段；1–200 字；同 requestId 重送回傳同一訊息；非作答階段 409 CHAT_CLOSED |

## 活動檢視（GET `/…/activities/:id/view` 的第 2 版新增欄位）

- `rulesEdition: 1|2`、`priorityEnabled`、`syncAfterClose`
- `units[].wagerEnabled`、`units[].deadlineAt`
- 學生：已關閉單位的 `referenceAnswers`（第 2 版）
- 題目清單：`kind: 'short'|'single-choice'|'multiple-choice'`；老師另含 `correctOptionIds`、`sheetUseReference`
