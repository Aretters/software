# 010 查詢軌跡與負載聯合通過契約（U3） [010-UI] [F-11] [F-14]

## A. 前端成對軌跡

同一份fixture ui010-v1、同一appRevision、固定role／phase／edition／資源revision、同一假時鐘，先訪問該情境所有合法panel並等待其原必要GET完成，再開始30秒穩態量測。基準B不切頁；對照N每3秒切一個合法work／screen，共10次。固定情境：owner準備／作答／結果、TA準備／作答／結果、學生課程與學生作答；TA只循環權限矩陣的合法項目，單一等待區可重選。

以method＋路徑類別分類，分別計數view輪詢、panel初始化、course-detail、其他原必要GET及POST／PUT／DELETE。實際ID需去識別為路徑類別，不保存cookie／UID／答案／body。

每個情境須同時滿足：
1. N與B的view輪詢數相同、同時活躍view實例最高1、ETag未因純切頁重置。
2. 穩態N與B每類GET數相同；已預訪panel初始化GET均0，course-detail不因切screen額外讀取；沒有多出的定時器。
3. N與B業務寫入均0；導航本身不提交／判分／寫回。
4. 另列cold-visit情境：首次GET未完成往返只計1次初始化；原revision變更合法讀取獨立測，不混入穩態等量條件。

完成後輸出test-results/ui-alignment/trace.json：schemaVersion=1、feature=010、fixtureId=ui010-v1、appRevision、情境列表、B／N分類計數、view實例／ETag檢查及passed。appRevision是對apps/web/src產品來源排序後內容雜湊（不含.env、憑證及測試資料），不是只記HEAD；故未提交的實作也可精確對照。缺欄、少情境、passed=false或雜湊不符皆失敗。

## B. 負載驗證消費軌跡證據

擴充tests/load/run.ts，新增選用參數--ui-trace=<檔案>；舊命令不帶參數仍可跑原基線，但不能聲稱010聯合通過。010命令如下（僅實作後可執行）：

```powershell
npm.cmd run test:load -- --profile=classroom --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
npm.cmd run test:load -- --profile=overload --mode=classroom-v1 --rules-edition=2 --opening=all --ui-trace=test-results/ui-alignment/trace.json
```

runner先驗schema／fixture／所有情境及目前appRevision，不通過直接拒絕執行010模式；通過才跑原009固定資料負載，輸出同一appRevision、trace雜湊與原負載結果。軌跡用來證明純切頁不增加伺服器負載，不重播虛構導航HTTP或增加業務寫入。

## C. 固定基線與判定

保持seed009、10組、100場×10單位×2子題。40端三輪，每輪至少15秒，原送答不減量、額外8摘要GET/秒；80端兩輪各60秒，原160送答/秒外加16摘要GET/秒，既有輔助GET保留。退載後連續5秒每秒探測1次，摘要維持。

010聯合通過必須A全部情境通過且B兩個命令退出0；正常送答p95≤2秒、超量原429／503清楚拒絕、退載5秒內恢復、無500／連線失敗／崩潰、已接受答案無遺失／錯排／重算，摘要成功內容與目前組籍相符。摘要與送答延遲分開記錄，不用摘要替換送答。任何一項缺證據標未執行或失敗。

證據是「前端零額外負載＋相同來源版本的原負載通過」，不是40／80台真實瀏覽器同時操作；真實手機、投影、Azure與共同確認仍另行驗收。禁止用原runner無--ui-trace的結果代替010聯合驗證。
