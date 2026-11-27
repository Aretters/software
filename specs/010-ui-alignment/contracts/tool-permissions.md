# 010 工具權限矩陣（U1） [010-UI] [F-01] [F-09] [F-13]

此表固定現有伺服器的最終可用範圍，不新增權限、不修改API。準／答／果指prepare／answer／results；「—」代表不提供操作。有效session、課程TA關係、目前組籍與原版次是共同前提。admin資格不等於活動owner或TA，無相關活動資格仍拒絕。

## classroom-v1 第1／2版

| 工具／動作 | 活動owner | 本課TA | 活動學生 | 原限制與定位 |
|---|---|---|---|---|
| 活動view與原題目讀取 | 準／答／果 | 準／答／果 | 本場準／答／果的原過濾view | TA準備只呈現原等待資訊，不因導航多查monitor |
| progress、judgment-audit | 準／答／果（原query） | 準／答／果（原query） | — | 顯示放monitor；GET資料來源仍原teaching-query，不給學生 |
| 單筆判分／改判 | 答／果 | 答／果 | — | 僅已關題、有原答案、版本正確且寫回互斥允許；不能在準備或未關題提前判 |
| 批次判分／批次歷史 | 答／果 | 答／果 | — | 沿用原目標版本與全成全拒；history讀取不產生新權力 |
| 復原批次 | 答／果且自己建立 | 答／果且自己建立 | — | grading_batch.owner_teacher_id必須等於當前actor；owner也不能復原TA的批次，且原後續修改檢查保持 |
| results.csv整場CSV | 果 | — | — | 路由雖allowAssistant，resultsSnapshot仍核對owner，不能以入口檢查推定成功 |
| ranking／Report／Report CSV教師工具 | 果 | — | — | bonus-routes教師工具直接核對活動owner；TA不得沿用教師role URL認領 |
| 本組Report／Report CSV | — | — | extended且果，僅自己組 | 學生沿用原group_id；不接收任意groupId |
| Replay | 果 | — | 果且原本已授權範圍 | 教師replay仍owner-only；學生保留原replay過濾及publicVersion，不縮減或擴張原欄位 |
| Clusters答案歸類 | 答／果 | — | — | cluster-snapshot在worker再次核對owner；路由allowAssistant不是最終授權 |
| display-status讀取 | 準／答／果 | 準／答／果，唯讀 | — | teaching-query允許TA讀；準備期不為新UI新增輪詢，既有需要的讀取不擴資料 |
| display pause／release／recovery | 依原第1版狀態允許 | — | — | teacherProof owner-only；版本／互斥／unknown保護保持；第2版不提供作答中展示 |
| 正式export／export-recovery | 依原版次及原寫回狀態允許 | — | — | 第1版原明確寫回與查核保留；第2版原關題後同步不增手動寫入者 |
| 參考答案編輯／用老師答案寫回選擇 | 原允許的答／果 | — | — | owner-only，原closed及版次限制照舊；學生只能讀原已授權公布內容 |
| 開始／開題／關題／結束／刪除／設定／題目定義 | 原owner合法phase | — | — | 不因tabs、Google教師資格或admin提升活動操作權 |
| 公用leaderboard／top-five | 原公開欄位 | 原公開欄位 | 原本場授權及公布規則 | 不是上述owner-only ranking工具的替代私有通道；第2版結果原全榜政策保持 |

上表是010呈現目標；後端某些唯讀端點在更早phase可讀，不代表010要新增提前入口。所有「答／果」還須通過原單位與版本條件，不能把活動phase當唯一授權。

## 歷史legacy／scoring-priority／extended

保持原版次能力；不為缺少的工具補表、補分數或新入口。這些歷史活動的owner操作按原流程；沒有classroom教師證明的舊分支不自動承認課程TA。學生只保留原已加入活動可讀結果，extended原Report／Replay與原公用規則保持。矩陣的classroom TA判分能力不得套用到舊engine owner-only分支。

## 原始碼依據與驗收

- auth/activity-owner.ts、activity/rules.ts及http/prepare-routes.ts：路由與可信教師／TA證明。
- activity/teaching-engine.ts、teaching/grading-batches.ts：只judge／grading-batch／grading-undo允許TA，undo另限批次建立者。
- http/bonus-routes.ts、activity/results-resolver.ts、db/worker.ts：CSV、ranking／report／replay與clusters的最終owner檢查。
- activity/teaching-query.ts：原progress、audit、display-status唯讀範圍；寫回及reference仍由owner命令檢查。

T015／T021／T034須逐列驗證可見入口、合法成功及原拒絕；TA對owner-only工具不得得到成功資料或造成寫入。錯誤HTTP／code沿原端點，不為取得統一錯誤而改後端；遇路由與operation拒絕差異，記錄實際拒絕而非將工具開放。010本輪只讀程式，未宣稱上述真人／整合測試已跑。

批次列表undoable不等於建立者資格。UI僅在有可信本人建立關聯時稱「可復原」；無法確認時不得保證成功，可沿用原明確復原請求由伺服器核對，清楚呈現原拒絕，不把清單旗標當授權。不新增後端欄位或改成owner可復原所有批次。
