ALTER TABLE activity ADD COLUMN mode TEXT NOT NULL DEFAULT 'legacy' CHECK(mode IN ('legacy','scoring-priority'));
ALTER TABLE submission ADD COLUMN wager INTEGER CHECK(wager IS NULL OR (typeof(wager)='integer' AND wager BETWEEN 0 AND 3));
CREATE TRIGGER scoring_wager BEFORE INSERT ON submission
WHEN (SELECT mode FROM activity WHERE id=NEW.activity_id)='scoring-priority' AND NEW.wager IS NULL
BEGIN SELECT RAISE(ABORT,'wager required'); END;
CREATE TRIGGER scoring_submission_locked BEFORE UPDATE ON submission
WHEN (SELECT mode FROM activity WHERE id=OLD.activity_id)='scoring-priority'
BEGIN SELECT RAISE(ABORT,'submission immutable'); END;
CREATE TABLE question_round (
 activity_id TEXT NOT NULL, question_no TEXT NOT NULL, ordinal INTEGER NOT NULL CHECK(ordinal>=0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','open','closed')),
 opened_at INTEGER, priority_until INTEGER, closed_at INTEGER,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 PRIMARY KEY(activity_id,question_no), UNIQUE(activity_id,ordinal),
 FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no)
) STRICT;
CREATE UNIQUE INDEX one_open_round ON question_round(activity_id) WHERE status='open';
CREATE TABLE priority_state (
 activity_id TEXT NOT NULL, group_id TEXT NOT NULL, miss_streak INTEGER NOT NULL DEFAULT 0 CHECK(miss_streak>=0),
 PRIMARY KEY(activity_id,group_id), FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE TABLE round_eligibility (
 activity_id TEXT NOT NULL, question_no TEXT NOT NULL, group_id TEXT NOT NULL, eligible INTEGER NOT NULL CHECK(eligible IN (0,1)),
 PRIMARY KEY(activity_id,question_no,group_id),
 FOREIGN KEY(activity_id,question_no) REFERENCES question_round(activity_id,question_no),
 FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE TRIGGER eligibility_fixed_update BEFORE UPDATE ON round_eligibility BEGIN SELECT RAISE(ABORT,'eligibility immutable'); END;
CREATE TRIGGER eligibility_fixed_delete BEFORE DELETE ON round_eligibility BEGIN SELECT RAISE(ABORT,'eligibility immutable'); END;
CREATE TABLE judgment (
 activity_id TEXT NOT NULL, group_id TEXT NOT NULL, question_no TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','correct','incorrect')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 PRIMARY KEY(activity_id,group_id,question_no),
 FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE score_entry (
 activity_id TEXT NOT NULL, group_id TEXT NOT NULL, question_no TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0), delta INTEGER NOT NULL, created_at INTEGER NOT NULL, request_id TEXT NOT NULL,
 PRIMARY KEY(activity_id,group_id,question_no,revision),
 FOREIGN KEY(activity_id,group_id,question_no) REFERENCES judgment(activity_id,group_id,question_no)
) STRICT;
CREATE TRIGGER score_append_only_update BEFORE UPDATE ON score_entry BEGIN SELECT RAISE(ABORT,'score immutable'); END;
CREATE TRIGGER score_append_only_delete BEFORE DELETE ON score_entry BEGIN SELECT RAISE(ABORT,'score immutable'); END;
CREATE VIEW group_score AS SELECT g.activity_id,g.id AS group_id,COALESCE(SUM(s.delta),0) AS total_score
FROM activity_group g LEFT JOIN score_entry s ON s.activity_id=g.activity_id AND s.group_id=g.id GROUP BY g.activity_id,g.id;
CREATE TABLE operation_receipt (
 activity_id TEXT NOT NULL REFERENCES activity(id), request_id TEXT NOT NULL,
 kind TEXT NOT NULL, digest TEXT NOT NULL, response TEXT NOT NULL,
 PRIMARY KEY(activity_id,request_id)
) STRICT;
