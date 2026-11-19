# Implementation Plan — 老師身分與活動建立

**Branch** `master` | **Date** 2026-11-19 | **Spec** [spec.md](spec.md)

## Summary

首頁進入老師端後提供自行註冊、登入、建立具名活動。沿用 React 與 Fastify，新增老師資料、會話歸屬及建立操作防重。活動所有讀取、操作與 Google Sheets 匯入寫回都驗證擁有者。

以 [組件圖](../../diagrams/teacher-onboarding-components.puml)、[類別圖](../../diagrams/teacher-onboarding-classes.puml)、[時序圖](../../diagrams/teacher-onboarding-sequence.puml) 及同目錄三張 PNG 作為藍圖。Auth 對應老師註冊及會話，活動服務對應建立和歸屬驗證，資料庫對應老師、活動與建立操作。Google 授權隔離是既有整合的必要配套，不另擴充使用者流程。

## Technical Context

- Language/Version — TypeScript、Node.js 24.x；保留既有 strip-types 執行方式。
- Primary Dependencies — 現有 React、Vite、Tailwind CSS、Fastify、better-sqlite3；密碼使用 Node crypto 非同步 scrypt，不新增身分服務。
- Storage — SQLite WAL，沿用單一 writer Worker，交易完成註冊唯一性、活動建立與防重。
- Testing — Vitest、現有 integration 和 load runner；Google 外部呼叫以假客戶端自動測試，真人授權另記錄。
- Target Platform — 老師本機瀏覽器、學生手機或瀏覽器；沿用老師與學生分開的伺服器入口。
- Project Type — 本機網頁服務及 SPA。
- Performance Goals — SC-005 建立後 2 秒內顯示結果，連測 3 次；同操作並行重送 10 次只建立一次。沿用既有負載基線，加入認證突發與跨老師隔離測試。
- Constraints — 4 KiB JSON 上限、既有 Host/Origin 檢查；帳密不得記錄；密碼計算不在 SQLite Worker 執行；授權檢查必須在可信任邊界。
- Scale/Scope — 多老師各自活動，至少兩老師與一學生驗收；本期不含公開部署、忘記密碼、電子郵件驗證或管理員審核。

## Constitution Check

| 原則 | 設計前與設計後結果 |
| --- | --- |
| I 核心一致 | 本功能標記 F-01/F-02/F-03/F-05；保留既有核心及 002 未完成項目。涉及共用入口的變更仍需交付前交叉驗收，不宣稱另一組已接受新增規則。 |
| II 角色及階段 | 本機老師入口註冊；有效老師會話加活動擁有者驗證，階段規則沿用。學生 API 不提供老師註冊。 |
| III 伺服器順序 | 不改搶答順序；建立操作以交易及唯一鍵防重。 |
| IV Sheets 往返 | 保留動態題號及答案格核對；先驗證活動 owner，再讀寫該老師已授權的 Sheets client。 |
| V 可重現驗收 | quickstart 定義正常、邊界、並發、越權、遷移及負載證據；未執行項目保持未驗收。 |
| VI 圖表優先 | 三張既有 puml/PNG 為主要藍圖；實作後核對組件責任、關聯及互動順序。 |
| 機敏資料 | FR-009 使用者明確選擇網頁自助帳密，持久化只存加鹽雜湊；部署機敏設定仍用環境變數，OAuth 設定沿既有受忽略憑證檔流程。 |

設計前及 Phase 1 後皆通過。使用者已指定自助註冊，無待決授權問題。憲章未另作修改；密碼供應差異依 spec FR-009 與 Assumptions 記錄。

## Project Structure

```text
specs/003-teacher-onboarding/
  spec.md
  plan.md
  research.md
  data-model.md
  contracts/http.md
  quickstart.md
apps/server/
  db/                         # 版本化遷移及既有核心 schema
  src/auth/                   # 老師帳號、密碼及會話
  src/activity/               # 建立、防重、歸屬查詢
  src/http/                   # 註冊、登入及所有老師端路由
  src/sheets/                 # 依 teacherId 隔離 OAuth client
apps/web/src/
  main.tsx                    # 原角色入口
  teacher/                    # 註冊、登入、具名建立及既有活動畫面
  api/                        # 會話及錯誤處理
tests/                        # 現有單元、整合、負載測試
```

維持現有 monorepo，新增模組限於既有責任。具體檔名與任務於 tasks 階段拆解。

## Implementation Design

1. 先建立逐項紀錄的遷移 runner 與備份驗證，新增 Teacher、session.teacher_id、Activity.name/owner_teacher_id、CreateOperation。遷移不修改答案或格位。
2. 完成註冊與登入。登入成功換新隨機 token；會話綁 teacherId。註冊成功回登入畫面，不直接授予會話。
3. 所有老師端活動路由共用 owner guard，包括 view、開始、結束、匯入、匯出及重試；外部 I/O 前及提交交易時再驗證權限和階段。
4. 活動名稱和 requestId 由新表單送出，建立及防重紀錄同交易。網路重試保持相同 requestId，成功後新建操作才換 UUID。
5. 每位老師獨立持有 OAuth 記憶體狀態與 client。登入另一老師不取得前一老師的 token；CLI 驗收不當作任何網頁老師的授權。
6. 提供自身會話恢復、自己的活動列表和活動選取，刷新後可繼續原活動。活動識別可放 URL，所有資料仍由伺服器授權。
7. 執行 quickstart、記錄結果並核對三張圖。002 計分、優先權仍依其計畫另行處理，本期不自動完成相關任務。

## Complexity Tracking

僅保留一個資料庫 writer 與既有架構。原環境老師帳號作相容入口，理由是安全接管舊活動；任意新註冊帳號不得接收歷史活動。

## 實作補充（2026-11-19）

- 會話 token 只經安全 Set-Cookie 傳送；JSON、日誌及瀏覽器持久化儲存不得包含 token。Google token 僅伺服器記憶體保存。
- loopback OAuth callback 不要求 teacher Path cookie；授權操作捕捉發起的 teacherId/tokenHash，在交換前與保存 token 前向資料庫重驗該會話。登出、換帳號或到期後不能保存舊操作的授權。
- scrypt 固定 N=16384、r=8、p=1、64-byte key、16-byte 隨機鹽及 64 MiB maxmem，註冊與登入共用有限運算佇列。
- 檔案資料庫在首次套用 003 前用 SQLite VACUUM INTO 建立同目錄 .before-onboarding-時間.sqlite 備份，涵蓋 WAL 已提交內容。正式資料未在本次測試中開啟。
- 原環境帳號允許保留既有非 ASCII 名稱；新註冊仍嚴格採規格的 ASCII 帳號格式。POST /teacher/session 保留為登入相容別名，與 /teacher/login 共用完全相同驗證。
