# 004 驗收指南

2026-11-21：本輪已將備份修正整合至含 005 雲端功能的 main；下方早期規劃敘述保留作歷史。最新實測見 acceptance.md 的合併後整合紀錄；T049／T050 與 005 T014 人工驗收仍未完成。

準備活動後可設定整場倒數；畫面自動附目前 activityRevision 與重試 UUID。版本衝突時等輪詢更新後重新設定。寫回結果不明時先使用「只讀查核寫回狀態」，無終止證據保持鎖定，不能反覆寫入。師生使用雲端同源網址時仍由 authorizeGoogle 完成 Web OAuth；本機維持 Desktop OAuth。

## 執行指令

Node.js 24，專案根目錄，所有自動化用暫存 DB/假 Google，不指向正式資料。

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:load -- --profile=classroom
npm.cmd run test:load -- --profile=overload
npm.cmd run test:load -- --profile=classroom --mode=scoring-priority
npm.cmd run test:load -- --profile=overload --mode=scoring-priority
npm.cmd run test:load -- --profile=classroom --mode=extended
npm.cmd run test:load -- --profile=overload --mode=extended
npm.cmd run dev
```

2026-11-21：extended profile 已新增並納入本輪負載測試；實際數據見 acceptance.md 的最新紀錄，不以本段指令本身代替結果。

## 故事獨立驗收

| 故事 | 正常 | 邊界 |
| --- | --- | --- |
| US1 CSV | 中文/逗號/換行可還原、列包含正確順位 | 公式注入、無答案、跨老師/未結束拒絕 |
| US2 題組 | 兩子題一次提交，分別 wager/判分 | 缺/多/重複小題、任一非法、同組雙端並發皆無部分提交 |
| US3 遞補 | 第一名錯、第二名對，結果與寫回採第二名 | 較早 pending、全錯、改判、原格已被他人改動、未知寫回不盲重試 |
| US4 排行 | 負分及同分 1/1/3、改判同步 | 作答中任何學生不可取得榜單、pending 暫定 |
| US5 報告 | 本組提交/分數/勝者/已判對答案正確，CSV 可讀 | 不能指定他組、無已確認答案不捏造 |
| US6 歸類 | 精確與≥0.85 建議群集且保留原文 | 中文/空白/全半形、長文/200 筆/逾時降級不堵塞搶答 |
| US7 回放 | 題號、時間、原序及正式勝者一致 | 相同時間按 receiptSeq、缺開題時間、未結束、切題卸載取消動畫 |
| US8 倒數 | 全場到期自動關閉整組並結束 | 截止±1ms/恰好、入列等待、手動競爭、重啟、關閉計時 |

同機兩老師、兩組學生及同組雙端隔離驗證。實體手機及投影結果另記錄；作答時投影不得暴露他組資料。真人 Google 授權後，只用同意的測試表寫回、讀回並還原，記錄非目標格未變。

## Evidence

將程式版本、Node版本、資料集、指令、預期/實際、通過/失敗/未執行原因寫 acceptance.md。原有 002 T028 與 003 人工驗收保持原狀，不以本輪文件生成代勾。

## 分析修正必驗案例（實作後執行）

- 版本：首次判定、非勝者、下注 0、改回 pending 各加一次；同值與 requestId 重播不加；並發舊 Judgment.revision 回 409。核對所有輸出快照版本組。
- 防重：答案陣列倒序仍回原成功；同 UUID 改 unit/內容回 409；其他組同 UUID 可正常提交；截止後原成功重試仍成功，交易故障新增答案與 receipt 都為 0。
- 寫回：60 秒 lease/15 秒續租、舊 fence 不能解新鎖、送出前失敗安全釋放；送出後失聯/重啟保持 unknown；僅讀回吻合但無終止證據不能解鎖；舊工作確定終止後逐格核對 expected/pre-write/mixed 三種結果。用假 Google 可延遲完成的測試驗證舊請求，不能只測 timeout exception。
- 歸類：門檻恰 0.85、emoji code points、NFKC 後 128/129、200/201、輸入順序打亂及 A~B/B~C/A!~C；驗證 complete-link 不連鎖、逾時 Worker 真正終止，完整精確桶仍回傳。

本輪文件檢查與 PNG 生成不代表上述功能測試已通過；人工 Google、手機與新範圍共同確認保持未完成。

## U1 驗收案例（實作後執行，尚未通過）

使用隔離 DB 與可暫停的分析 Worker；以 `npm.cmd run test:integration` 執行 T032/T035 對應案例，以 `npm.cmd test` 執行 T034 UI 案例。

| 案例 | 操作與預期 |
| --- | --- |
| 新答案與失效 | 題目版本0，第一組成功送出後為1；分析中第二組送出使版本2。舊工作回 submissionRevision=1/currentSubmissionRevision=2/stale=true，原快照仍只有第一組，不得當新版快取；重新分析版本2含兩組。 |
| 同題並發 | 兩組各首次成功送出，版本共+2；同組兩端只能一筆成功，版本只+1。 |
| 題組及回滾 | 兩子題成功各+1；重播、缺項、非法下注及注入交易故障時各版本與答案/receipt一同不變。 |
| 無關變更 | 判分、改判、開關題或另一題新增提交不改本題submissionRevision；本題文字快取不誤失效。 |
| 亂序與輪詢 | 新分析先回、舊分析後回或舊view輪詢晚回，UI保持已知較新版本；回應完成後才新增的答案由後續view輪詢提示失效，不自動無限重算。 |
| 切題與角色隔離 | 切題/切活動/登出後舊回應不顯示；其他老師拒絕，學生JSON/ETag不新增全組版本或計數。 |
| 持久及降級 | 重啟維持版本；200/201、逾時等降級仍帶版本，approximateComplete與stale分別驗證。 |

記錄資料、實際命令、版本、預期/實際與未執行原因到 acceptance.md；本輪只定義驗收，不代勾任務。

## 2026-11-29 交付彙整（T050）

八項 E 編號、FR-001 至 FR-013、SC-001 至 SC-007 的對照、實際命令、結果與未完成界線，已彙整於 acceptance.md 的「T050 最終共同交付彙整」一節。本指南的指令本身不代表結果，實際數據以該節引用的紀錄為準。Azure 是否已更新新版，該節未確認。
