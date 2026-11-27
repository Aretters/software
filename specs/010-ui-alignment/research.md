# 010 研究與決策 [010-UI]

**日期**：2026-11-27；依本機既有程式及固定參考提交研究，不是功能或真人驗收。

## 1. 資料擁有者與工作區

- **Decision**：沿用Prepare、Join、Courses持有既有資料／操作，新增純呈現導覽與分區；同活動不依工作區名稱換key。
- **Rationale**：Prepare與Join已有useActivityView，其effect按role／id保存ETag並輪詢；新工作區重掛載會重新讀取。Courses已有homeRequest／courseRequest及mySummary組籍對帳，必須保留並納入新目的區generation。
- **Alternatives considered**：每個分頁獨立取活動、重寫全域狀態或換路由套件，會擴大競態與請求數。選擇既有React／URL參數，不新增依賴。

## 2. 草稿與面板生命週期

- **Decision**：同活動、同授權範圍內，合法面板首次進入才掛載，之後保留並以hidden／inert控制可見及焦點；私有權限失效即清除。QuestionEditor與ActivityRules的輸入／intents不因切tab卸載。
- **Rationale**：QuestionEditor的選項ID、編輯內容與冪等intents在local state/ref；useResult雖不輪詢，重掛載仍會重新GET。允許首次目的頁原必要讀取及既有revision更新，但不能切回就重新讀。
- **Alternatives considered**：一開始掛載所有面板會提前查詢；每次卸載會掉草稿。離開活動或階段使面板不再合法時，已有dirty資料需提示，不能藉保留草稿保留操作權。

## 3. 導覽及登入

- **Decision**：集中解析既有角色路徑與query，新增screen及work白名單參數，沿用既有登入與returnTo安全驗證。Google callback回既有courses入口，不擴大OAuth返回網址白名單。
- **Rationale**：目前main決定courses／history／leaderboard，Prepare處理activity。需統一解析與popstate，不能讓新的畫面字串變成授權依據。
- **Alternatives considered**：照搬參考組hash及Firebase或改為教師共用密碼違反保留規則；新路由框架與後端路由不必要。

## 4. 建立及匯入

- **Decision**：來源選擇僅為UI偏好。仍先用既有建立意圖建立活動，再以原預覽／匯入操作設定；課程建立亦只用原課程入口。
- **Rationale**：Prepare.pending與Courses建立草稿承載原requestId防重；不能將「下一步」當第二次建立或學習單寫入授權。
- **Alternatives considered**：改成對方預覽後才建立會改交易語義，本輪不採用。

## 5. 響應與驗證

- **Decision**：使用既有CSS變數，1120px以下收合工作區目錄；360／390手機與1280桌面逐頁比較。Vitest驗證導航、焦點、草稿及請求數，真實瀏覽器／手機驗證尺寸與捲動。
- **Rationale**：參考workspace.js在1120切換目錄；jsdom不能證明真實版面沒有溢出，必須分開記錄證據。保留現有確認視窗取消優先。
- **Alternatives considered**：逐像素複製、音效／印章或測試通過就代勾手機驗收，都超出範圍。

研究問題已解決；共同確認與人工驗收仍待取得。代理唯讀研究已核對活動輪詢、面板查詢、建立意圖與學生草稿邊界，結論納入以上決策。

## 分析修訂研究

- **Decision U1**：按端點及最終operation核對工具；TA不能使用owner快照工具，批次undo只限本人建立，唯讀同步不代表可管理同步。
- **Rationale**：bonus路由allowAssistant與resultsSnapshot／cluster-snapshot最終owner檢查不同，不能從舊UI或前置檢查推定權限。
- **Alternatives considered**：改後端讓TA使用所有工具或以undoable作授權皆會擴權，拒絕採用。
- **Decision U2**：分開owner與navigation世代，同owner保留in-flight及資源快取，跨owner丟棄舊私有回應；寫入沿原intent查核。
- **Rationale**：單一世代會把合法同owner資料回應丟掉或重發，又可能把舊頁導航帶回。
- **Alternatives considered**：每切頁取消全部請求、取消寫入當作回滾或重建requestId，均不採用。
- **Decision U3**：產品來源內容雜湊綁定B／N軌跡與負載，runner明確消費manifest。
- **Rationale**：不依賴只有HEAD、人工聲稱對照或不含010證據的舊負載結果。
- **Alternatives considered**：增造導航HTTP、以摘要替換送答、把模擬稱真實裝置，都不採用。
