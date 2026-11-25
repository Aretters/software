# Data Model: 008

| 資料表 | 欄位重點 | 說明 |
|---|---|---|
| teacher_grant | identity_id PK、granted_by_sub、granted_at | 管理員授予的教師資格 |
| course | id、code（10 碼唯一）、name、owner_identity_id、owner_teacher_id | 課程 |
| course_staff | (course_id, identity_id)、role='ta' | 助教 |
| course_group | (course_id, id)、name、name_key（課內唯一）、scrypt_hash、credential_revision | 固定課程小組 |
| course_membership | membership_id、course_id、group_id、identity_id、joined_at、left_at | 組籍；部分唯一索引 (course_id, identity_id) WHERE left_at IS NULL |
| activity.course_id | 新欄位，可為 NULL | 課程活動 |
| course_session | token_hash → session（ON DELETE CASCADE）、identity_id、membership_id | 由組籍開出的學生活動工作階段 |
| submission_author | (activity_id, group_id, unit_id)、identity_id、display_name | 實際送出帳號 |
| judgment_audit | activity_id、group_id、question_no、status、revision、actor_teacher_id、actor_role（owner／ta）、created_at | 判分紀錄 |

不變量：

- 課程活動的 `activity_group.id` 等於 `course_group.id`，使各場活動的小組身分固定。
- Google 老師的 `teacher` 列 `credential_source='environment'`、無密碼、`username` 以 `google_` 開頭；只能經 `teacher_identity` 由 Google 取得工作階段。
- 退組設定 `left_at` 並刪除該組籍的 `course_session` 所屬 session；小組、出席、作答與分數保留。
