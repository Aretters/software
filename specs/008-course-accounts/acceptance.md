# 008 驗收紀錄

## 自動化證據（2026-11-25，Node v24.22.3）

| 測試 | 涵蓋 |
|---|---|
| `tests/integration/course-accounts.test.ts` 測試 1 | 兩位管理員（ADMIN_GOOGLE_SUBS）、非管理員授予被拒、未知 UID、教師資格後建課、10 碼代碼（大小寫不拘）、建組、錯誤／過短密碼、加入、每課一組、退組（重送無效）、改加入他組 |
| 同檔測試 2 | 課程活動（第 2 版）、活動代碼入口拒絕、三位學生經組籍進入（同組同 id）、送出者紀錄、助教加入／不能關題／檢視為 assistant／判分成功並記錄 actorRole=ta／不能建立活動／不能刪除活動、課程排行（甲組 3+4=7、乙組 0）、學生看不到小組管理資料、退組立即撤銷活動工作階段 |
| 同檔測試 3 | 重設組密碼（新組員須新密碼、既有成員不受影響）、刪除課程名稱確認、刪除後活動、小組、組籍全部移除 |
| `apps/web/src/courses-view.test.tsx` | 未登入只顯示 Google 登入、管理員授予 UID、帳號 UID 顯示、學生密碼長度檢查與加入後課程頁 |
| `tests/integration/enhancements-oidc.test.ts`（更新） | 老師端未連結的 Google 帳號可登入帳號頁，但沒有老師歷史與管理權 |

全套：`node node_modules/vitest/vitest.mjs run`、`npm run typecheck`、`npm run build` 結果見 PR 說明。

## 與 OpenSpec 組的對應

| 對方功能 | 本系統 |
|---|---|
| Firebase Google 登入 | 既有 Google OIDC（openid profile），功能相同；不使用 Firebase |
| adminUid／adminUids 設定檔 | `ADMIN_GOOGLE_SUBS` 環境變數（可多位），不傳給瀏覽器 |
| 管理員授予教師資格（UID） | 相同 |
| 教師建課、課程代碼、複製 | 相同（10 碼） |
| 助教以 UID 加入、共同批改、批改紀錄 | 相同（judgment_audit） |
| 學生 Google 帳號加入課程小組、每課一組、退組、找回組別 | 相同（「我的小組」） |
| 授課老師重設小組密碼 | 相同 |
| 課程排行榜 | 相同（2026-11-26：教學帳號不能以學生身分看） |
| 刪除課程與活動 | 相同（2026-11-26 起確認視窗） |
| 手動結束整場確認、最後一題關閉即結束 | 相同 |
| 舊版共用密碼入口 | 保留帳號密碼老師登入與活動代碼加入（非課程活動） |

## 人工驗收（T016）

- 已完成（依本人回報，記錄日期 2026-11-29；詳細日期與帳號數據未另行留存）：
  - Google Cloud 網頁用戶端已加入 `https://ncu-buzzer-tlg6.azurewebsites.net/oauth/identity/callback`，老師、助教、學生的 Google 帳號已加入 OAuth 測試使用者。
  - Azure 的 `ADMIN_GOOGLE_SUBS` 已設定（只記錄已設定，未讀取設定值）。
  - 以真實 Google 帳號走完管理員 → 老師 → 學生 → 助教流程。
- 兩組共同確認：本次回報未提及，仍保持未確認，不推定已完成。
