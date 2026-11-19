CREATE TABLE teacher (
 id TEXT PRIMARY KEY,
 display_name TEXT NOT NULL,
 username_normalized TEXT NOT NULL UNIQUE,
 username_display TEXT NOT NULL,
 credential_source TEXT NOT NULL CHECK(credential_source IN ('local','environment')),
 password_hash TEXT,
 state TEXT NOT NULL DEFAULT 'active' CHECK(state='active'),
 created_at INTEGER NOT NULL,
 CHECK((credential_source='local' AND password_hash IS NOT NULL) OR (credential_source='environment' AND password_hash IS NULL))
);
ALTER TABLE session ADD COLUMN teacher_id TEXT REFERENCES teacher(id);
DELETE FROM session WHERE role='teacher';
ALTER TABLE activity ADD COLUMN name TEXT NOT NULL DEFAULT '未命名活動';
ALTER TABLE activity ADD COLUMN owner_teacher_id TEXT REFERENCES teacher(id);
CREATE INDEX activity_owner ON activity(owner_teacher_id);
CREATE TABLE create_operation (
 teacher_id TEXT NOT NULL REFERENCES teacher(id),
 request_id TEXT NOT NULL,
 name TEXT NOT NULL,
 activity_id TEXT NOT NULL REFERENCES activity(id),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(teacher_id,request_id)
);
CREATE TRIGGER new_activity_owner BEFORE INSERT ON activity WHEN NEW.owner_teacher_id IS NULL
BEGIN SELECT RAISE(ABORT,'activity owner required'); END;
CREATE TRIGGER new_teacher_session BEFORE INSERT ON session WHEN NEW.role='teacher' AND NEW.teacher_id IS NULL
BEGIN SELECT RAISE(ABORT,'teacher identity required'); END;
