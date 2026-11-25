# HTTP Contract: 008

所有路由在角色路徑下（`/teacher/...`、`/student/...`），以 006 的 Google 歷史工作階段 cookie 辨識帳號；寫入需 JSON 與同源 Origin。

| 方法與路徑 | 內容 | 說明 |
|---|---|---|
| GET `/teacher/account` | — | `{uid, displayName, admin, teacher, courses:[{courseId,name,code,role}]}` |
| GET `/student/account` | — | `{uid, displayName, groups:[{courseId,courseName,courseCode,groupId,groupName,membershipId}]}` |
| POST `/teacher/account/grant-teacher` | `{uid}` | 管理員限定；403 ADMIN_REQUIRED、404 ACCOUNT_UNKNOWN |
| POST `/teacher/account/session` | `{}` | 發出老師 cookie；403 TEACHER_GRANT_REQUIRED |
| POST `/teacher/courses` | `{name}` | 需教師資格 |
| GET `/teacher/courses/:courseId`、GET `/student/courses/:courseId` | — | 課程、活動、排行；老師另含小組與助教，學生另含 myGroup |
| POST／DELETE `/teacher/courses/:courseId/tas` | `{uid}` | 擁有者 |
| POST `/teacher/courses/:courseId/groups/:groupId/password` | `{password}`（8–128） | 擁有者 |
| POST `/teacher/courses/:courseId/activities` | `{name, requestId}` | 擁有者，需老師 cookie；建立第 2 版活動 |
| DELETE `/teacher/courses/:courseId` | `{confirmName}` | 擁有者，需老師 cookie |
| POST `/student/courses/groups` | `{courseCode, groupName, password, create}` | 建立或加入；409 ALREADY_IN_GROUP／GROUP_EXISTS；403 GROUP_PASSWORD_INCORRECT |
| POST `/student/courses/:courseId/leave` | `{membershipId}` | 只退出該次組籍 |
| POST `/student/courses/activities/:activityId/enter` | `{}` | 發出學生活動 cookie |
| GET `/teacher/activities/:id/judgment-audit` | `?questionNo=` | 判分紀錄（擁有者與助教） |

既有路由變更：`POST /student/activities/join` 對課程活動回 409 COURSE_LOGIN_REQUIRED；`POST /teacher/activities` 對只有助教身分的 Google 帳號回 403；`GET /teacher/activities` 一併列出擔任助教的課程活動；`/teacher/activities/:id/view` 回傳 `viewerRole`。
