# Implementation Plan: 學習單題文匯入

**日期** 2026-11-28 · **Git** main · **功能** 012 · **憲章** 2.2.0

## Summary

老師從既有學習單入口預覽題號、題文及答案格，確認後同批保存。編輯器讀回保存的題文，學生沿用原可見階段。用組件圖界定讀取與呈現、類別圖定義對照資料、時序圖約束確認及提交邊界。

## Technical Context

沿用 Node、Fastify、SQLite、React、TypeScript 與 Vitest。沿用 Google 讀取與現有匯入路由，不加權限範圍。題文沿用既有題目定義及長度限制。以原單題／題組 fixture 加入具明確題文欄的變體，另保留原表作回歸。截圖只證明編輯畫面缺文，實際雲端表的題文欄名與版型待人工核對。設計提供保守回退。

## Constitution Check

| 原則 | 設計前與設計後核對 |
|---|---|
| I 追溯 | FR-001～005 沿用共用編號。兩組共同確認待取得。 |
| II 階段與權限 | 預覽與匯入限原權限及準備階段，學生按既有題目欄位與階段顯示。 |
| III 計分 | 保留題型、分數及收件資料規則，測試正常及邊界。 |
| IV 學習單 | 題文可缺省，保持舊表相容。既有動態題號與格位辨識、原寫回鎖及目的地驗證照舊。 |
| V 驗收 | 驗證指南含單題、題組、來源變更、取代及負載。真人 Google／Azure 待人工驗收。 |
| VI 三圖 | 使用規格的三圖與 PNG，實作後做圖碼核對。 |

無需憲章豁免。

## Project Structure

### Documentation (this feature)

[研究](research.md) · [資料模型](data-model.md) · [匯入契約](contracts/sheet-import.md) · [驗證指南](quickstart.md)

### Source Code (repository root)

- apps/server/src/sheets/import.ts：先完成既有格位解析，再附加題文與缺文原因。
- apps/server/src/sheets/import-route.ts：回傳預覽、核對來源與活動版本，再以原交易保存。確認基於預覽內容，保留既有格位指紋的用途。
- apps/web/src/teacher/Prepare.tsx：顯示逐題預覽與提示。保留覆蓋確認，成功後更新題目清單。
- 原題目讀取、編輯器與學生作答呈現沿用既有定義資料。測試擴充既有 sheets-import、import-questions 與 prepare 案例。

## Implementation Order

1. 建立單題、題組與舊表測試資料，鎖定原格位與題序。
2. 擴充預覽內容與來源版本驗證。
3. 以單一交易匯入題目、題文與必要搶答單位，接上預覽與編輯器。
4. 驗證舊版、撤權、取消取代、寫回及負載並核對三圖。

## Complexity Tracking

沿用各版既有匯入後狀態。題文只寫入該版本可用且已有支持的題文欄位，歷史版次不升版。無新增資料表或套件。

## U1／I1／U2 修訂

新版題文匯入與預覽防護組成同一交付單位。US1 可先完成解析與預覽，但正式保存只在 T016 防護完成後接上。T008 可建立尚未啟用的交易；T009 顯示預覽；T017 才接確認。單題與題組均用原格位建立簡答題，來源不足留空。精確欄名、重複處置、模式及取代範圍由契約統一定義。憲章第 II、IV 條維持原權限與安全寫回，無豁免。
