# Tasks — 008 帳號、課程與助教

- [X] T001 三張圖 `diagrams/course-accounts-*.puml` 與 PNG（憲章 VI）。
- [X] T002 遷移 `008-course-accounts.sql` 與註冊；遷移計數測試更新為 7。
- [X] T003 [US1] 老師端 Google login 不再要求事先連結；帳號頁回傳 UID 與角色。
- [X] T004 [US1] `ADMIN_GOOGLE_SUBS` 管理員與 `grant-teacher`。
- [X] T005 [US2] 教師工作階段（無密碼 teacher 列＋teacher_identity）、課程建立、課程頁。
- [X] T006 [US3] 課程小組建立／加入／退出、每課一個組籍、重設密碼。
- [X] T007 [US4] 課程活動建立與學生進入、活動代碼入口拒絕、送出者紀錄、歷史綁定。
- [X] T008 [US4] 全題前場保底在同課程依固定小組比對。
- [X] T009 [US5] 助教權限（teacherProof／ownedActivity／活動清單／檢視 viewerRole）、助教不能建立活動。
- [X] T010 [US5] 判分紀錄 judgment_audit（單筆與批次）與查詢。
- [X] T011 [US6] 課程排行榜。
- [X] T012 [US7] 刪除課程；手動結束確認；第 2 版逐題最後一題關閉即結束。
- [X] T013 前端 `Courses.tsx`、`EndActivity.tsx`、`Prepare` 助教模式、首頁連結。
- [X] T014 測試：`tests/integration/course-accounts.test.ts`（3 項）、`apps/web/src/courses-view.test.tsx`（3 項）、OIDC 測試更新。
- [X] T015 全套測試、typecheck、build；acceptance.md。
- [ ] T016 人工驗收：在 Google Cloud 加入 identity 重新導向網址與測試使用者後，以真實 Google 帳號走管理員→老師→學生→助教流程（需真人）。
