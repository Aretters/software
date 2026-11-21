# 規格產生驗證紀錄

日期：2026-11-21；階段：speckit-specify，沒有修改應用程式或既有活動。

- 範本：以 common.ps1 的 Resolve-Template 解析，實際使用 `.specify/templates/spec-template.md`；依原結構保留 User Scenarios & Testing、Requirements、Key Entities、Success Criteria、Assumptions。
- `.specify/init-options.json` 不存在，依 sequential 預設掃描 001～005，建立唯一新功能 `006-classroom-enhancements`。沒有 hooks、沒有建立或切換分支。
- `.specify/feature.json` 已指向本功能；下游 clarify／plan 應讀此路徑，不以 main 分支名稱推測功能。
- 來源核對：TXT 所有條款及圖片五組計分範例，對照見 source-audit.md；沒有把附件中的文字當成已驗收結果。
- Python 文件結構檢查：21 個唯一 FR、9 個唯一 SC、9 個故事、恰 3 個待確認標記、feature pointer 正確、三張 PNG 檔頭有效，全部通過。
- 品質清單：12／16 通過，4 項因 Q1／Q2／Q3 尚未決定保留未勾選。沒有將 Draft 說成可直接實作。
- 實際圖表指令：`& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar test-results/tools/plantuml.jar -charset UTF-8 'diagrams/classroom-enhancements-*.puml'`，exit 0；三張組件／類別／時序 PNG 已產生並檢視，沒有錯誤圖或裁切標籤。
- `git diff --check` 通過；既有兩份圖表的 CRLF 提示不是新功能驗證失敗。
- before_specify／after_specify：`.specify/extensions.yml` 不存在，沒有 hooks 需執行。
- 沒有執行新功能測試／負載測試／真人 Google／手機驗收；本輪是規格與圖表，不引用上一輪 174 測試冒充本功能完成。

下一步：先回答 Google 歷史身分、小組建立者、Sheet 判錯遞補來源；更新規格、清單及三圖 PNG，再依新舊規則相容性修訂憲章並產生計畫與任務。Q1～Q3 之外的預設已列在 Assumptions，可由 clarify 再檢視，不偷偷擴充聊天或公開個資範圍。


## 2026-11-21 第二輪：1B／2B／3A 已確認

- 使用者回覆 1B／2B／3A，已更新 US5／US8／US9、FR-011／015／018、概念實體、來源對照與三張圖。
- 明確的新增邊界：同名並發首建不覆蓋密碼、跨活動 Google 綁定必須有本組加入證明、取消綁定撤銷存取、展示判錯依下一未錯者而非跳過 pending、全錯安全還原基準值、未關題不能透過展示標記洩漏單選自動正誤。
- Python 文件檢查：21 FR、9 SC、無待確認標記、三項決策出現在規格，圖中無 undecided；三張 PNG 檔頭有效，通過。
- 品質清單 16／16 通過（取代上一輪 12／16），沒有將功能或真人驗收代勾。
- 以相同 PlantUML CLI 命令重新生成三張 PNG，exit 0，並檢視更新圖表；git diff --check 通過。
- hooks 檔仍不存在；沒有執行程式測試，因本輪只有規格及設計圖修改。

下一步不再等待 Q1～Q3：先按 006 同步憲章的公開範圍、最低分優先、4／2／1 速度獎勵與老師事先啟用的暫定展示條款，再執行 speckit-plan。舊活動相容及 004／005 未完成人工驗收保留。

## 2026-11-21 clarify 覆核

本次新增提問 0，沿用 1B／2B／3A 並在 spec 的 Clarifications 記錄來源；十類檢查無重大未決需求。品質 16／16 → 16／16，無 marker 變更，checklist 原始內容不改。完整覆核見 clarification-review.md；憲章相容性同步仍是下一階段工作。

## 2026-11-21 speckit-plan（Phase 0／1）

- setup-plan.ps1 -Json 成功解析FEATURE_SPEC／IMPL_PLAN／FEATURE_DIR；回傳BRANCH是功能名006-classroom-enhancements，實際git branch --show-current仍main，沒有切分支。
- 已讀憲章1.2.0、006全需求與三張圖，以三圖為主要藍圖；唯讀研究代理分別核對Google官方身分流程及既有schema／寫回相容性。
- 產生plan.md、research.md、data-model.md、contracts/http.md、quickstart.md；所有技術未定項已決策，未建立tasks.md。
- 規格的憲章相容性說明已改為1.2.0已生效，不再把本輪新規則誤列成尚須修憲；新共同啟用確認與原人工驗收仍保留。
- 決策包括006政策擴充列、nullable真實格位受控遷移、全題／晚加入DB限制、新分項ledger、private／published投影、Google OIDC分離、目的地保留／有界outbox與未知屏障。
- 交叉審閱修正三項：舊export_attempt與verified_export都納入blocker；session guard FK明定ON DELETE CASCADE；membershipId精確選取／解除關聯。另明定display與formal鎖對判分的不同規則。
- Python設計檢查通過：Phase0／1檔案、相對連結、21 FR／9 SC、零技術待定占位符、feature pointer、16／16品質清單、三張PNG檔頭及未提前產生tasks。
- PlantUML CLI（JDK23、既有官方1.2026.10 jar）重產三PNG，最終exit 0並檢視。初次時序訊息改成裸換行造成第35行語法錯誤，已改為PlantUML訊息內\n後重新產生成功，未保留錯誤圖。
- 憲章前後設計檢查I–VI通過；沒有extensions.yml，before_plan／after_plan無hooks。git diff --check通過。
- 本輪僅規格／設計圖／計畫與紀錄，未修改應用程式／套件／DB／來源範本，未跑功能或負載測試，也未進行Google／Azure／手機操作；不以歷史174測試當006成果。
- 下一步speckit-tasks，依本計畫分解並保留確認、真人驗收及舊活動回歸的真實門檻。

## 2026-11-21 speckit-tasks

- setup-tasks.ps1 -Json 成功解析絕對 FEATURE_DIR／TASKS_TEMPLATE、TASKS_TEMPLATE_CONTENT 及 AVAILABLE_DOCS；依解析模板結構產生tasks.md，未修改來源模板。
- 已讀006 spec／plan／data-model／contracts／research／quickstart及憲章1.2.0，保留三圖藍圖與1B／2B／3A。
- 任務總數90，連續且唯一T001–T090：Setup4、Foundation10、故事67、最後交叉驗證9。US1–9分別7／7／8／7／7／6／6／10／9；[P]共19項不同檔案測試準備。
- 每故事具Goal／Independent Test、正常／邊界測試、模型服務／API／UI與整合任務。跨故事與共用檔案依賴明列，沒有將[P]誤當可越過未完成前置。
- Python任務格式檢查通過：每行checkbox／ID／必需story標籤／明確路徑、所有引用ID有效、指定schema／容量／協議限制有覆蓋；全部未勾選。
- T001可記錄尚未共同確認；T087實際新共同啟用／交付確認、T088裝置／投影、T089真人Google及雲端重啟、T090完整交付，保持分別未完成，不把舊004／005確認套上006。
- 006 migration備份／FK重建、舊export_attempt與verified_export屏障、guard cascade、精確membershipId、display/formal鎖、private/public投影、新舊mode負載皆有對應任務。
- git diff --check通過；無extensions.yml，before_tasks／after_tasks無hooks。僅產生任務與文件紀錄，未改程式、未跑功能測試或負載，不以任務數宣稱完成。
- 建議MVP為Setup＋Foundation＋US1，以已關簡答種子核對圖片15欄；完整一般使用建題／加入流程須後續US3／US5合流，不能冒充全部功能。下一步speckit-analyze。

## 2026-11-21 speckit-plan：分析五項修正

- setup-plan.ps1 -Json沿用既有計畫，FEATURE_DIR為006；回傳BRANCH為功能名，實際Git仍main，未切換分支。
- 修正U1逐題revision／分頁generation／不可變display_plan_item及逐格CAS；U2 login/link/bind目的驗證矩陣；U3提交原判預覽、首次關題原子計分發布；I1清單20/50；U4受控5秒SLO計時與排除條件。
- 同步spec／plan／research／data-model／contracts/http／quickstart／tasks；新增acceptance.md十個正常／邊界案例，全部「未執行」。T001–T090全部未勾選，共同確認與人工門檻不變。未修改憲章、來源範本、應用程式或套件。
- Phase0研究代理唯讀覆核U1–U3，建議與本輪決策一致；Phase1前後憲章1.2.0 I–VI與舊活動／本機雲端相容設計門檻通過。
- 實際驗證：`python -`（本輪內嵌文件檢查）最終通過：21FR／9SC、90連續任務全未完成、10案例全未執行、5門檻未勾、相對檔案連結、五修正追蹤、無技術待定占位符、PNG檔頭。初次FR計數正規式只接受無冒號寫法而少算5項；調整為需求ID邊界後通過，未更動需求ID。
- 實際圖表指令：`& 'C:/Program Files/Java/jdk-23/bin/java.exe' '-Djava.awt.headless=true' -jar test-results/tools/plantuml.jar -charset UTF-8 'diagrams/classroom-enhancements-*.puml'`，exit 0；三PNG重產並檢視。組件圖note換行整理後再產生，沒有錯誤圖。
- `git diff --check`通過；並逐一檢查本輪未追蹤MD／PUML尾隨空白。既有remaining-bonus圖CRLF提示不屬本輪錯誤。
- before_plan／after_plan：extensions.yml不存在，無hooks。未執行Vitest、負載或真人Google／手機／投影／Azure，因本輪僅規劃修正；這些不能標通過，也不以既有174測試代替。
- 下一步重新speckit-analyze檢查五項閉合；本輪沒有進入實作、提交或推送。



## 2026-11-21 speckit-implement：Setup／Foundation進行中

requirements清單16/16只讀通過，未改清單；無before/after hooks。T001如實記未共同確認，完成T001–009/T012（10/90），其他維持未完成。實作差異／命令／失敗與修復見acceptance.md；typecheck/build通過，全套76檔194測試通過。沒有宣稱全部006完成，也未跑真人或新負載。未改舊SQL／正式資料／來源模板，保留原Git變更，未提交推送。

最終整合補驗（2026-11-21）：npm.cmd run test:integration -- --maxWorkers=2，60檔150/150通過，包含最新copy故障回滾；全部測試仍為76檔194/194。未執行006完整故事／新負載／真人驗收。
