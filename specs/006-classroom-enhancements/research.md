# 006 Research Decisions

日期：2026-11-21。已讀現有 schema／路由／單 writer／授權與展示圖；研究代理只唯讀核對，沒有實作或操作真實帳號。所有技術未定項已形成下列決策。

## R1 活動政策與相容

**Decision**: bonus_profile 仍只有 base／extended；006 由 activity_rules 的 `rules_version=classroom-v1` 明確辨識。新建立畫面須勾選／確認規則，API 不省略政策就默默啟用。沒有擴充列的所有舊活動原樣分派。
**Rationale**: 004 有 CHECK 且大量程式以 profile 分流，直接加第三值會破壞舊操作與遷移。
**Alternatives considered**: 把 extended 一律改成新規則會追溯舊成績；重建整個 app 則重複 005 與既有安全邊界。

## R2 手動題目、可空格位與遷移

**Decision**: 新增 006 migration，保留所有已發布 SQL。現有 question 的 sheet_id／target_row／target_col 都 NOT NULL，不能只加 metadata 就假裝能存無表題；以 SQLite 標準受控重建流程改成三者同時 NULL 或全有效，保留原 PK／FK 目標與數值。另有 question_definition 保存真實 ordinal、content／kind／options／reference，單選正解只在受限資料投影中使用。舊題不補造題文，舊分派不要求新內容欄位。
**Rationale**: 不用假的儲存格座標湊過限制，也不讓手動題撞原位置 UNIQUE。
**Alternatives considered**: 虛構 sheetId／座標易被匯出；另建整套 submission／judgment 家族會造成雙份真實來源。

遷移在服務監聽前獨占執行：一致備份；在 BEGIN 前保存並暫停該連線 FK 檢查；交易內建新表、明欄複製、替換、重建已知索引／trigger；foreign_key_check／資料對照後提交，在 finally 恢復 FK。任何驗證失敗回滾、恢復 FK、不對外 listen。不能用 writable_schema 字串改寫，也不能先把舊表 rename 讓 FK 指向錯表。實作前在目前 better-sqlite3 的 SQLite 版本上測此路徑，不依賴新版 SQLite 才新增的 ALTER 功能。[SQLite 表結構變更](https://www.sqlite.org/lang_altertable.html)、[外鍵規則](https://www.sqlite.org/foreignkeys.html)。

## R3 全題開放、晚加入與活動碼

**Decision**: 新 migration 原子取代 one_open_unit 唯一索引為模式約束 trigger；非006或 sequential 仍拒絕第二個 open。006 all 開始時一次開全部單位，結束／expire 交易關閉全部，不只 `.get()` 一個。只替換 group_create_in_prepare 的 insert 限制，允許006 answer 首建組，其他活動及已開組名修改／刪除限制不變。
**Rationale**: 這兩個既有 DB 約束會阻擋新流程，不是只改 UI 可解。
**Alternatives considered**: 移除所有限制會使舊活動多開；逐次開500單位會出現部分開始。

原活動碼 unique 只涵蓋 prepare；006 晚加入不能遇到兩個相同活躍代碼。新增活動的配置交易必須排除所有 prepare／answer 活動已用代碼，並讓其他新建舊政策活動也避開006保留碼。既有重複代碼不重寫；006 不取得與任何既有活躍活動相同的碼。加入查找只回唯一可加入活動，歧義拒絕，不挑第一筆。

## R4 分項帳本與 pending

**Decision**: 新 append-only score_component_entry 以獨立 scoreRevision 而非 judgment.revision 為鍵，component 為 wager／speed。006 不再寫舊 score_entry，舊活動仍只讀原帳本，避免雙計。改判／batch／undo 在同一 writer 交易重算受影響題所有組，對差額入帳，命令一次 resultRevision。
**Rationale**: 他組改判可改本組速度分，但本組 judgment revision 沒變，原主鍵無法表達。
**Alternatives considered**: 偽增所有組判定版本混淆稽核；只讀時計分無法追溯速度獎勵的發放與撤回。

依 receiptSeq 遍歷：correct 前沒有 pending 時，已知正確名次可確認4／2／1；前方有 pending 且仍可能進前三者獎勵待定、暫不入帳。已確定至少三個更早 correct 後，其後 correct 的速度分確定為0，不被更後 pending 影響。押注分獨立。所有計算採整數；不靠秒數四捨五入並列。

## R5 私有、已發布與展示的三條投影

**Decision**: 單選原判隨提交保存，老師可看未計分預覽；有效judgment與帳本在首次關題才套用原判，未關單位分數為0且不公開；student／public／history 只讀 published projection。publicVersion 僅隨可公開內容變更，不洩漏隱藏 auto judgment／全組提交數。即時展示在未關單位時把全部有效答案視為待確認，按原序選第一筆，不能用未公開的 auto incorrect 偷偷跳過它。
**Rationale**: 僅隱藏 correctOption 不夠；分數、候選變化及版本也可能洩漏正解。
**Alternatives considered**: 直接共享 teacher snapshot 或 ledger 合計會暴露未關題正誤；取消即時展示不符合3A。

## R6 密碼與草稿

**Decision**: 沿用 Node scrypt／random salt，透過既有 AuthLimits（2 執行＋8 等待）計算；組名沿用 trim 後精確比對，不採答案歸類的 NFKC／小寫。首建時先明確確認；交易內重讀組名唯一及 credentialRevision，不能用預先檢查覆蓋競爭勝者。student_session_guard 的session FK設ON DELETE CASCADE；密碼重設撤銷舊 group session並連帶刪guard，原已驗證歷史關聯仍保留，除非另外解除綁定。
**Rationale**: 密碼計算不能堵 writer，持有舊登入不能繼續綁新歷史。既有歷史關聯是曾經合法加入證據，不因課堂換密碼抹除過往紀錄。
**Alternatives considered**: 老師預建違反2B；只在前端驗密碼或保存明文不合規。

密碼重設的同ID不同秘密意圖以環境 `OPERATION_INTENT_KEY` 的HMAC辨識，只存digest；key至少32隨機bytes並跨重啟保持一致，不把密碼或可離線猜測摘要存receipt。

草稿使用 sessionStorage，schemaVersion＋帳號／組別／活動／單位＋題目版本作鍵。無個人登入時以不含 token 的本地會話世代隔離；成功／登出清除，重連先對帳。失敗保留當前表單，損毀／配額提示；不採跨裝置未送出同步。

## R7 OIDC 與 Sheets 分離

**Decision**: Google 歷史登入新增獨立 authorization-code OIDC，scope 為 openid profile，不要求學生 Sheets 權限。既有 Desktop／Web Sheets token 不能直接當身分。後端以 Google 官方驗證函式庫驗簽、iss、aud、exp，額外檢查 nonce／必要的 azp；唯一身分鍵為 provider＋sub，不用 email／名稱認領。[Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect)、[驗證 ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)。
**Rationale**: 現有 Sheets flow 只有 access_token 與 spreadsheets scope，沒有驗證身分。
**Alternatives considered**: 直接 decode JWT、相信前端 claims 或用 tokeninfo 作正式登入都不採；學生共用老師授權不符合主體隔離。

## R8 回呼、會話與手機環境

**Decision**: 歷史登入用 Web client；state／nonce／PKCE S256 皆隨機，一次性 pending intent 上限200、10分鐘，綁 purpose／role／發起會話世代／returnTo。角色 cookie 維持 Strict；另有10分鐘 HttpOnly／Lax、限 callback path 的瀏覽器 nonce cookie。回呼驗此 cookie、state，依purpose矩陣查適用的原 session／密碼版本；login無原組會話時只驗瀏覽器及必要history身分，link／bind不能省略原會話驗證，不把 Strict cookie 未送到 callback 視為登出。
**Rationale**: 現有 web-oauth-routes 已指出跨站回呼不送 Strict 角色 cookie；僅信 URL state 也不足以建立新登入身分。
**Alternatives considered**: 將角色 cookie 全改 Lax 擴大原安全邊界；使用老師 Desktop loopback 給學生手機會回到錯誤裝置。

localhost 開發可登記各角色固定 callback；LAN HTTP 手機作答保留，但其 Google 歷史登入須 HTTPS 可達 origin。手機不能用 server 的127.0.0.1當自己的 loopback；本機環境與雲端共用業務服務但不假稱 HTTP LAN 可滿足 Google redirect 要求。[Web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)、[Native OAuth／PKCE](https://developers.google.com/identity/protocols/oauth2/native-app)、[Loopback 限制](https://developers.google.com/identity/protocols/oauth2/resources/loopback-migration)。

## R9 歷史綁定

**Decision**: history session 與 group／teacher session 分離；學生 Google 登入本身不給作答資格。直接POST history-binding需要history＋group兩個有效會話且密碼世代一致；OIDC purpose=group-bind可由有效group會話發起，在callback驗Google後同交易建立history與綁定（已有history則sub須一致），原group／密碼版本再驗一次；歷史 row 保留 group/activity FK，不補造個人答案。解除關聯以membershipId精確指定並驗owner，立即撤銷，老師原資料不刪。同帳號一場多個已驗證關聯時，歷史詳情明確選該membership。老師首次連結 Google 必須有既有有效老師登入，不依 email 自動連結。只持久保存必要 sub／關聯／本系統 session 雜湊，不保存 Google refresh token／ID token。
**Alternatives considered**: 把表格編輯權當歷史權限、名稱自動跨場配對或已結束活動任意自認組員均拒絕。

## R10 Sheet 共用協調

**Decision**: display／formal 共用 verified_export 及一個 write-coordinator，增加 purpose／display_generation／逐格版本快照與持久目的地保留。資源鍵是 spreadsheetId＋sheetId，不以 title 當身分；所有活動（含舊政策）的後續 claim 都檢查資源，避免另一場繞過新保護。
**Rationale**: 現有 activity.export_lock 只能阻同一活動，無法阻兩活動寫同一分頁。
**Alternatives considered**: 純記憶體鎖在重啟失效；另寫 display 背景 write 會繞過原 unknown／fence。

006 teaching-engine依purpose驗鎖：display pending/unknown允許判分／batch／undo，只更新desired不改in-flight計畫；formal pending/unknown仍409阻止改判。舊活動鎖語義不變，新有效收件不等待外部I/O。

遷移先收集 verified_export 及舊 base/legacy export_attempt 的 pending／unknown 操作為 destination_blocker（source_kind＋source_id），一個目的地可有多個 blocker，不任選一筆解鎖。目的地保留不能以 lease 到期推論遠端終止；只有查證所有舊操作終止且原格核對後才釋放。其他活動收到409 DESTINATION_IN_USE，不自動建立新 Sheet 或接管別場基準值。

## R11 合併 outbox 與版本

**Decision**: writer 交易只記 desired display 與 outbox，不呼叫 Google。每活動／分頁合併最新期望，desired 只在來源／顯示文字／暫定狀態改變時加一；32個待處理活動、1個外部執行，超量持久標 blocked-capacity並掃描補排，不丟狀態。外部工作固定 immutable plan 後依既有 60秒 lease／15秒續租、typed baseline／實際 before／expected／readback 執行。
**Rationale**: 80端後到答案不應造成80次 Sheet 寫入；外部延遲不佔收件 FIFO。
**Alternatives considered**: 每提交都寫、無界 queue 或 Promise.race 後繼續發新寫入均拒絕。

展示合併與節流依每位老師及專案的讀／寫預算，保留正式匯出額度；429採截斷退避與明確未同步狀態，可能已送出的不明變更不能自動重送。官方Sheets對請求有分鐘配額，不能假設每次提交都能寫表。[Sheets 使用限制](https://developers.google.com/workspace/sheets/api/limits)。

途中 desired 改變，舊成功只能記舊 plan 的 verified 值，不能把最新 desired 標 synced。unknown 不自動重送；新的 desired 可更新，但目的地外部寫入保持屏障。手動正式寫回先停止該場展示排程並核對最新版本，不與 in-flight 交錯。

## R12 尺度與最小依賴

**Decision**: 保留單 server／SQLite writer 與目前輪詢。新批次判分限同一小題≤200目標、題目編輯單筆≤32KiB、題組提交≤64KiB；結果與歷史分頁，單頁≤50，公用榜限允許欄位。遇容量限制回明確錯誤，不承諾無限規模。
**Alternatives considered**: 目前無需 Redis／多副本 DB／WebSocket；新題型也不需 AI API。

## Research completion

以上已解決政策識別、FK／nullable mapping、全題限制、分數帳本、私有發布、Google 身分與回呼、目的地鎖及 outbox 的技術未定項。保留的是實作與真人驗收工作，不是未回答的需求；共同啟用確認仍依憲章另記，不能以本研究代為確認。

## R13 分析 U1／U2／U3／I1／U4 收斂

**Decision**: 採data-model §10的逐格版本向量＋分頁generation、purpose驗證矩陣與關題生效狀態表；清單統一20/50；5秒SLO範圍統一spec SC-007與quickstart §8。
**Rationale**: 多題版本不能以單一scalar代表；無組登入與綁組需要不同授權前提；原判保存不等於正式結算，明確交易時點可避免漏算／重算與提前公開。
**Alternatives considered**: 單一selectionRevision確認多格會誤標新desired；所有callback都要求group session會阻擋先登入；提交即寫正式分會讓未關題有效成績與發布邊界混淆；只放寬驗收指南不改SC會造成不同測試口徑。

本輪唯讀研究覆核現有文件及既有設計，不變更外部套件選型、不進行真人登入或寫表。具體正常／邊界見acceptance.md；共同啟用及真人驗收保持未完成。
