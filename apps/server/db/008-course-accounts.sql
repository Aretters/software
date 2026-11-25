-- 008: Google accounts, courses, fixed course groups, teaching assistants (OpenSpec parity, phase 2). Adds tables/columns only.
CREATE TABLE teacher_grant (
 identity_id TEXT PRIMARY KEY REFERENCES google_identity(id),granted_by_sub TEXT NOT NULL,granted_at INTEGER NOT NULL
) STRICT;
CREATE TABLE course (
 id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE CHECK(length(code)=10),name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
 owner_identity_id TEXT NOT NULL REFERENCES google_identity(id),owner_teacher_id TEXT NOT NULL REFERENCES teacher(id),created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE course_staff (
 course_id TEXT NOT NULL REFERENCES course(id),identity_id TEXT NOT NULL REFERENCES google_identity(id),role TEXT NOT NULL DEFAULT 'ta' CHECK(role='ta'),added_at INTEGER NOT NULL,
 PRIMARY KEY(course_id,identity_id)
) STRICT;
CREATE TABLE course_group (
 course_id TEXT NOT NULL REFERENCES course(id),id TEXT NOT NULL,name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 40),name_key TEXT NOT NULL,
 scrypt_hash TEXT NOT NULL,credential_revision INTEGER NOT NULL DEFAULT 1 CHECK(credential_revision>=1),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
 PRIMARY KEY(course_id,id),UNIQUE(course_id,name_key)
) STRICT;
CREATE TABLE course_membership (
 membership_id TEXT PRIMARY KEY,course_id TEXT NOT NULL,group_id TEXT NOT NULL,identity_id TEXT NOT NULL REFERENCES google_identity(id),joined_at INTEGER NOT NULL,left_at INTEGER,
 FOREIGN KEY(course_id,group_id) REFERENCES course_group(course_id,id)
) STRICT;
-- One current group per account per course; leaving keeps the row (and the group's answers and scores).
CREATE UNIQUE INDEX course_membership_current ON course_membership(course_id,identity_id) WHERE left_at IS NULL;
ALTER TABLE activity ADD COLUMN course_id TEXT REFERENCES course(id);
CREATE INDEX activity_course ON activity(course_id);
-- Student activity sessions opened from a course membership: the actual account behind each submission.
CREATE TABLE course_session (
 token_hash TEXT PRIMARY KEY REFERENCES session(token_hash) ON DELETE CASCADE,identity_id TEXT NOT NULL REFERENCES google_identity(id),membership_id TEXT NOT NULL REFERENCES course_membership(membership_id)
) STRICT;
CREATE TABLE submission_author (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,unit_id TEXT NOT NULL,identity_id TEXT NOT NULL REFERENCES google_identity(id),display_name TEXT,created_at INTEGER NOT NULL,
 PRIMARY KEY(activity_id,group_id,unit_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
-- Grading history: who judged what and when (owner or teaching assistant).
CREATE TABLE judgment_audit (
 audit_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL REFERENCES activity(id),group_id TEXT NOT NULL,question_no TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','correct','incorrect')),
 revision INTEGER NOT NULL,actor_teacher_id TEXT NOT NULL REFERENCES teacher(id),actor_role TEXT NOT NULL CHECK(actor_role IN ('owner','ta')),created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX judgment_audit_question ON judgment_audit(activity_id,question_no,created_at);
