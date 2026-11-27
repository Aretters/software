# 010 逐頁配置與操作差異 [010-UI]

## 比對基線與證據限制

- 讀取日期：2026-11-27；另一組[公開倉庫](https://github.com/Jiruiii/software_project)，唯讀下載，未執行其程式。
- 參考提交：`714d05db8469d29b3fc80a9b1e6e149190bf8f7b`（2026-11-26）。固定提交而非跟隨main變動；未證實對方線上部署與此版本相同。
- 本系統提交：`d924ee5f73a0b9e462fc07570a4c20674727b3dc`。
- 下表是原始碼可確認的畫面結構差異；未做雙站同尺寸截圖及真人逐步操作，像素間距／實際斷點效果尚未驗收。不能以「來源有此按鈕」推定帳號具有權限。

## 逐頁差異與目標

| ID／角色或階段 | 另一組配置／來源 | 我們目前配置／來源 | 010目標與保留邊界 |
|---|---|---|---|
| UI-01 未登入入口 | courses.html有學生／老師助教切換與Google登入；index.html另有活動代碼加入與教師入口 | main.tsx角色首頁分流，再連到Google課程／歷史與原活動管理 | 同一入口可辨認角色與課程／一般活動目的地；保留本系統現有Google及非Google登入，不改成Firebase或教師共用密碼 |
| UI-02 登入後導覽 | workspace.js建立頂端工作區目錄與帳號選單，窄畫面收合 | main.tsx以頁首回首頁及文字連結切換；Courses.tsx帳號卡在首頁 | 固定工作區導覽與帳號選單，顯示目前課程／工作區；目的地保留現有權限與返回脈絡 |
| UI-03 我的帳號 | courses.js的account目的頁呈現帳號與UID複製，登出在選單 | Courses.tsx帳號卡與課程列表同頁 | 帳號資料獨立目的區、選單可到達，UID按鈕與提示正確；不額外索取email或頭像權限 |
| UI-04 我的課程 | courses.js首頁以課程卡片／橫列與快捷列呈現，角色標授課或助教 | Courses.tsx以活動式文字按鈕列表，加入及建立小組表單常駐 | 卡片列表及快捷操作，清楚分辨本組／授課／助教；空清單有可行下一步，不改課程所有權 |
| UI-05 加入／建立小組 | courses.js的join與create-team各自表單 | Courses.tsx兩張表單同頁上下排列 | 兩個獨立目的區，保留課程碼、組名、密碼及現有驗證；不改固定組籍或密碼規則 |
| UI-06 課程活動／學生總分 | courses.js的course有頂部操作列、組別與總分摘要、活動卡片及每場得分，背景更新 | Courses.tsx活動按鈕旁已有009參加及分數、總分卡與明確更新 | 頂部摘要與活動卡片對齊，009所有分數狀態及更新按鈕保留；不移植背景輪詢 |
| UI-07 課程管理／排行 | workspace.js及courses.js分出新增課程、課程排行、加入助教、重設密碼與admin授予教師 | Courses.tsx依角色在單頁放排行、助教、密碼、刪除及授予教師表單 | 既有操作分至相同語義入口；本課管理在課程脈絡，帳號級工具在管理入口；保留教學帳號學生榜單限制，不新增權限 |
| UI-08 老師建活動／匯入 | index.html直接建立與學習單匯入切換，預覽後建立 | Prepare.tsx先建活動，再用QuestionEditor或匯入表單設定 | 入口提供建立方式選擇與清楚下一步，保留原建立／匯入副作用與防重；此輪不要求複製對方「預覽後才建立」交易語義 |
| UI-09 老師準備中 | app.js renderTeacherWorkspace以設定、題目與計分、已加入小組分頁；標題／狀態與開始動作明確 | Prepare.tsx把規則、編題、Google、匯入、時限及開始集中長頁 | 準備預設活動設定，題目與計分及小組分區；不完整仍不能開始；原規則及快速建題保留 |
| UI-10 老師作答／批改 | index.html題目導覽及批改主區；app.js預設monitor，工具分頁 | Live.tsx並列計分控制、進度篩選、同步、歸類；Prepare另放參考答案與結束 | 作答與批改為主區，題目導覽在旁或手機上方，工具另區；保留批次／復原、合法開關題與結束確認，私有批改不放公用投影 |
| UI-11 老師結果／工具 | app.js結束預設results，保留monitor與tools；回放、歸類為工具 | Results.tsx及ExtendedResults整合結果、CSV、回放、判分、同步等 | 結果摘要／排行、待批改返回入口、更多工具分區；保留學生可看原授權回放的既有能力，不照搬對方僅教師入口限制 |
| UI-12 學生準備／作答 | index.html活動摘要及題目卡片；app.js每單位題目、下注與送出；回饋在題目附近 | Join.tsx、Answer.tsx、BatchAnswer與QuestionAnswer依版次處理，已有倒數／狀態 | 摘要→題目與共用下注→送出／回饋順序對齊；保持題組一次交卷、原鎖定、防重、優先與截止，不新增提示音或正誤印章 |
| UI-13 學生成果／歷史 | index.html本組報告、CSV與結果；courses.js獨立history及leaderboard目的頁 | student/Results、results/Report與History；main.tsx連結進入 | 導覽目的地與成果區一致；保留本組隔離、已公布限制、009課程摘要，不擴充或縮減原歷史權限 |
| UI-14 桌面／手機互動 | workspace.js目錄與帳號選單、Escape與焦點復原；CSS與app.js移動側區 | style.css已有響應樣式，各功能分區與頁首連結，未有同一工作區目錄 | 1280桌面、390及360手機使用相同目的地，目錄可收合，鍵盤可操作，寬表局部捲動；顏色字型可不同 |

## 來源定位

參考固定提交的主要來源：
- [頁面骨架與老師／學生區域](https://github.com/Jiruiii/software_project/blob/714d05db8469d29b3fc80a9b1e6e149190bf8f7b/public/index.html)
- [老師工作區與階段切換](https://github.com/Jiruiii/software_project/blob/714d05db8469d29b3fc80a9b1e6e149190bf8f7b/public/app.js)
- [共用導覽及帳號選單](https://github.com/Jiruiii/software_project/blob/714d05db8469d29b3fc80a9b1e6e149190bf8f7b/public/workspace.js)
- [課程入口](https://github.com/Jiruiii/software_project/blob/714d05db8469d29b3fc80a9b1e6e149190bf8f7b/public/courses.html)
- [課程、組別、帳號、管理及歷史畫面](https://github.com/Jiruiii/software_project/blob/714d05db8469d29b3fc80a9b1e6e149190bf8f7b/public/courses.js)

本系統來源是apps/web/src/main.tsx、courses/Courses.tsx、teacher/Prepare.tsx、teacher/Live.tsx、teacher/Results.tsx、student/Join.tsx、student/Answer.tsx、student/BatchAnswer.tsx、student/QuestionAnswer.tsx、results及History相關元件。這些只作本輪差異證據，不是指定後續實作結構。

## 對齊契約

- 同角色、同階段對照配置與動作順序，不以對方的登入或帳號權限替代本系統規則。
- 主頁標題與活動狀態在頂部；主要導覽在內容前；課程卡片在列表主區；帳號選單在頁首尾側；內容主要動作在所屬區塊操作列；刪除／結束等危險操作與一般動作區隔。
- 圖片第4項的009已完成能力納入新配置，其他先前未選功能不藉此重新加入。
- 同步、計分、優先、截止與題組規則不隨版面調整；若後續發現某對齊需變更業務契約，必須先回規格界定，不能當作純UI暗改。
- 視覺細節可不同；比較結果與真實手機／雲端驗收仍未完成。010兩組共同確認待取得，來源取得不代表對方同意010範圍。
