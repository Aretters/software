# 012 驗收紀錄

兩組共同確認、真實 Google 單題與題組試算表、Azure 驗收待完成。基線以既有單題、題組和標記式測試資料核對。

## 本輪測試

- npm.cmd test -- sheets-question-text sheets-import import-questions prepare.test fallback-writeback bonus-writeback-http：6 檔 17 項通過。測到單題／題組保存並讀回、原格位、缺文、公式、超限、重複欄標、缺預覽、改來源及取代確認。首次整合測試發現入口欄位白名單需加 mode 和 previewToken，修正後重跑通過。
- npm.cmd run typecheck、npm.cmd run build：通過。
- 原寫回測試通過。含題文活動的完整寫回、其他特定邊界及 40／80 端負載待補。兩組共同確認、真實試算表與 Azure 仍待驗收。
- 題文從表頭同區塊唯一可辨識的題文欄讀取。已覆蓋單題和題組共用合併格，尚未驗證同時有獨立共用與小題文字來源的實際範本。
