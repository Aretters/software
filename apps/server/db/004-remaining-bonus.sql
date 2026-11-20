-- 004: extended activities; released migrations remain unchanged.
ALTER TABLE activity ADD COLUMN bonus_profile TEXT NOT NULL DEFAULT 'base' CHECK(bonus_profile IN ('base','extended'));
ALTER TABLE activity ADD COLUMN duration_seconds INTEGER CHECK(duration_seconds IS NULL OR duration_seconds BETWEEN 1 AND 3600);
ALTER TABLE activity ADD COLUMN deadline_at INTEGER;
ALTER TABLE activity ADD COLUMN result_revision INTEGER NOT NULL DEFAULT 0 CHECK(result_revision>=0);
ALTER TABLE activity ADD COLUMN export_fence INTEGER NOT NULL DEFAULT 0 CHECK(export_fence>=0);
ALTER TABLE activity ADD COLUMN export_lock TEXT;
CREATE TABLE question_unit (
 activity_id TEXT NOT NULL REFERENCES activity(id),id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('single','group')),
 main_no TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','open','closed')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),opened_at INTEGER,priority_until INTEGER,closed_at INTEGER,
 PRIMARY KEY(activity_id,id),UNIQUE(activity_id,ordinal)
) STRICT;
CREATE UNIQUE INDEX one_open_unit ON question_unit(activity_id) WHERE status='open';
ALTER TABLE question_round ADD COLUMN unit_id TEXT;
-- Composite FK is enforced by triggers, since unit identifiers are scoped by activity.
DROP INDEX one_open_round;
CREATE UNIQUE INDEX one_open_round ON question_round(activity_id) WHERE status='open' AND unit_id IS NULL;
CREATE TRIGGER unit_round_insert BEFORE INSERT ON question_round WHEN NEW.unit_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM question_unit WHERE activity_id=NEW.activity_id AND id=NEW.unit_id)
 BEGIN SELECT RAISE(ABORT,'unknown unit'); END;
CREATE TRIGGER unit_round_update BEFORE UPDATE ON question_round WHEN NEW.unit_id IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM question_unit WHERE activity_id=NEW.activity_id AND id=NEW.unit_id) OR (NEW.status='open' AND NOT EXISTS(SELECT 1 FROM question_unit WHERE activity_id=NEW.activity_id AND id=NEW.unit_id AND status='open')))
 BEGIN SELECT RAISE(ABORT,'unit not open'); END;
CREATE TABLE unit_membership (
 activity_id TEXT NOT NULL,unit_id TEXT NOT NULL,question_no TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 19),
 PRIMARY KEY(activity_id,question_no),UNIQUE(activity_id,unit_id,ordinal),
 FOREIGN KEY(activity_id,unit_id) REFERENCES question_unit(activity_id,id),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no)
) STRICT;
CREATE TABLE batch_receipt (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,request_id TEXT NOT NULL,unit_id TEXT NOT NULL,
 payload_digest TEXT NOT NULL CHECK(length(payload_digest)=64),response TEXT NOT NULL CHECK(json_valid(response)),batch_received_at INTEGER NOT NULL,first_receipt_seq INTEGER NOT NULL CHECK(first_receipt_seq>0),
 PRIMARY KEY(activity_id,group_id,request_id),UNIQUE(activity_id,group_id,unit_id),
 FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id),FOREIGN KEY(activity_id,unit_id) REFERENCES question_unit(activity_id,id)
) STRICT;
CREATE TABLE question_submission_version (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,submission_revision INTEGER NOT NULL DEFAULT 0 CHECK(submission_revision>=0),
 PRIMARY KEY(activity_id,question_no),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no) ON DELETE CASCADE
) STRICT;
INSERT INTO question_submission_version SELECT q.activity_id,q.question_no,(SELECT COUNT(*) FROM submission s WHERE s.activity_id=q.activity_id AND s.question_no=q.question_no) FROM question q;
CREATE TRIGGER question_version_init AFTER INSERT ON question BEGIN INSERT INTO question_submission_version VALUES(NEW.activity_id,NEW.question_no,0); END;
CREATE TRIGGER submission_version_increment AFTER INSERT ON submission BEGIN UPDATE question_submission_version SET submission_revision=submission_revision+1 WHERE activity_id=NEW.activity_id AND question_no=NEW.question_no; END;
CREATE TABLE verified_export (
 operation_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL REFERENCES activity(id),fence INTEGER NOT NULL CHECK(fence>0),
 result_revision INTEGER NOT NULL CHECK(result_revision>=0),target_digest TEXT NOT NULL CHECK(length(target_digest)=64),
 lease_expires_at INTEGER NOT NULL,mutation_issued INTEGER NOT NULL DEFAULT 0 CHECK(mutation_issued IN (0,1)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failed','unknown')),
 request_id TEXT NOT NULL,request_digest TEXT NOT NULL,created_at INTEGER NOT NULL,UNIQUE(activity_id,fence),UNIQUE(activity_id,request_id)
) STRICT;
CREATE TABLE verified_export_cell (
 operation_id TEXT NOT NULL REFERENCES verified_export(operation_id),question_no TEXT NOT NULL,sheet_id INTEGER NOT NULL CHECK(sheet_id>=0),target_row INTEGER NOT NULL CHECK(target_row>=0),target_col INTEGER NOT NULL CHECK(target_col>=0),
 baseline_json TEXT NOT NULL CHECK(json_valid(baseline_json)),before_json TEXT NOT NULL CHECK(json_valid(before_json)),expected_json TEXT NOT NULL CHECK(json_valid(expected_json)),last_verified_json TEXT CHECK(last_verified_json IS NULL OR json_valid(last_verified_json)),
 PRIMARY KEY(operation_id,question_no),UNIQUE(operation_id,sheet_id,target_row,target_col)
) STRICT;
CREATE TABLE export_audit (
 id INTEGER PRIMARY KEY,operation_id TEXT NOT NULL REFERENCES verified_export(operation_id),event TEXT NOT NULL,created_at INTEGER NOT NULL
) STRICT;
