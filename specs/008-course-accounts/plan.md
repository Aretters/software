# Implementation Plan: 008 帳號、課程與助教

**Branch**: `008-course-accounts` | **Spec**: [spec.md](spec.md) | **Diagrams**: `diagrams/course-accounts-{components,classes,sequence}.puml`

## Summary

沿用 006 的 Google 身分流程（openid profile、PKCE、歷史工作階段 cookie），在其上加入教師資格、課程、固定課程小組與助教。不引入 Firebase：功能與 OpenSpec 組相同，身分提供者改用本系統既有的 Google OIDC。

## Constitution Check

- II 角色權限：課程權限（擁有者／助教／成員）一律由伺服器判定；助教只開放讀取與判分。
- III 伺服器判定：組籍、送出者、判分紀錄都在單一 writer 交易中寫入。
- 安全：管理員名單只在伺服器環境變數；組密碼 scrypt；Google 老師沒有密碼。
- VI 圖表優先：三張 008 圖先完成並轉 PNG。

## Design

1. **帳號**：`historySession`（006）辨識 Google 帳號；老師端 login 不再要求事先連結。`/teacher/account`、`/student/account` 回傳 UID、名稱與角色資料。
2. **教師與工作階段**：`teacher_grant` 記錄資格。`POST /teacher/account/session` 對有資格或擔任助教的帳號建立（或沿用）無密碼的 `teacher` 列並以 `teacher_identity` 連結，發出一般老師 cookie，讓所有既有老師頁面直接可用。
3. **課程與小組**：`course`、`course_group`、`course_membership`（部分唯一索引確保每課一個現行組籍）。密碼在主執行緒雜湊／核對，worker 交易內以 credential revision 防止競態。
4. **課程活動**：擁有者經 `course-activity-create` 呼叫既有 `createClassroomActivity`（第 2 版）並設定 `activity.course_id`。學生 `enter-activity` 以課程小組 id 建立 `activity_group`、`group_credential`、學生工作階段、`course_session` 與 `identity_membership`。
5. **助教**：`teacherProof(…, allowAssistant)` 與 `ownedActivity(…, allowAssistant)` 只在讀取與判分路徑允許課程助教；檢視回傳 `viewerRole`，前端隱藏管理操作。
6. **紀錄**：`submission_author`、`judgment_audit`；進度表與 `judgment-audit` 查詢。
7. **排行**：`courseLeaderboard` 以已公布單位的分數彙總。
8. **刪除課程**：逐一呼叫 007 `deleteActivity`，再刪組籍、小組、助教與課程。
9. **前端**：`courses/Courses.tsx`（`/teacher?courses=1`、`/student?courses=1`）、`teacher/EndActivity.tsx`、`Prepare` 助教模式。

## Structure

```
apps/server/db/008-course-accounts.sql
apps/server/src/courses/courses.ts
apps/server/src/http/course-routes.ts
apps/web/src/courses/Courses.tsx, teacher/EndActivity.tsx
tests/integration/course-accounts.test.ts, apps/web/src/courses-view.test.tsx
```
