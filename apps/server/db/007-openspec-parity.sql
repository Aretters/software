-- 007: OpenSpec parity. Rule edition 2 for newly created classroom activities. Adds columns/tables only; earlier released SQL stays immutable.
ALTER TABLE activity_rules ADD COLUMN rules_edition INTEGER NOT NULL DEFAULT 1 CHECK(rules_edition IN (1,2));
ALTER TABLE activity_rules ADD COLUMN priority_enabled INTEGER NOT NULL DEFAULT 1 CHECK(priority_enabled IN (0,1));
ALTER TABLE activity_rules ADD COLUMN sync_after_close INTEGER NOT NULL DEFAULT 0 CHECK(sync_after_close IN (0,1));
ALTER TABLE activity_rules ADD COLUMN previous_auto_match INTEGER NOT NULL DEFAULT 0 CHECK(previous_auto_match IN (0,1));
ALTER TABLE question_unit ADD COLUMN wager_enabled INTEGER NOT NULL DEFAULT 1 CHECK(wager_enabled IN (0,1));
ALTER TABLE question_unit ADD COLUMN deadline_at INTEGER;
ALTER TABLE question_definition ADD COLUMN choice_mode TEXT NOT NULL DEFAULT 'single' CHECK(choice_mode IN ('single','multiple'));
ALTER TABLE question_definition ADD COLUMN sheet_use_reference INTEGER NOT NULL DEFAULT 0 CHECK(sheet_use_reference IN (0,1));
CREATE TRIGGER parity_rules_frozen BEFORE UPDATE OF rules_edition,priority_enabled,sync_after_close,previous_auto_match ON activity_rules WHEN (SELECT phase FROM activity WHERE id=OLD.activity_id)<>'prepare' BEGIN SELECT RAISE(ABORT,'classroom policy frozen'); END;
CREATE TRIGGER parity_unit_wager_frozen BEFORE UPDATE OF wager_enabled ON question_unit WHEN (SELECT phase FROM activity WHERE id=OLD.activity_id)<>'prepare' BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER parity_choice_mode_frozen BEFORE UPDATE OF choice_mode ON question_definition WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TABLE activity_deletion (activity_id TEXT PRIMARY KEY,started_at INTEGER NOT NULL) STRICT;
CREATE TABLE question_correct_option (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,option_id TEXT NOT NULL,
 PRIMARY KEY(activity_id,question_no,option_id),FOREIGN KEY(activity_id,question_no,option_id) REFERENCES question_option(activity_id,question_no,option_id)
) STRICT;
CREATE TRIGGER question_correct_option_locked_insert BEFORE INSERT ON question_correct_option WHEN EXISTS(SELECT 1 FROM activity WHERE id=NEW.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_correct_option_locked_update BEFORE UPDATE ON question_correct_option BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_correct_option_locked_delete BEFORE DELETE ON question_correct_option WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) AND EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TABLE submission_option (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,option_id TEXT NOT NULL,
 PRIMARY KEY(activity_id,group_id,question_no,option_id),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no),
 FOREIGN KEY(activity_id,question_no,option_id) REFERENCES question_option(activity_id,question_no,option_id)
) STRICT;
CREATE TRIGGER submission_option_immutable_update BEFORE UPDATE ON submission_option BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER submission_option_immutable_delete BEFORE DELETE ON submission_option WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TABLE activity_chat_message (
 message_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL REFERENCES activity(id),group_id TEXT NOT NULL,request_id TEXT NOT NULL,
 body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 200),created_at INTEGER NOT NULL,
 UNIQUE(activity_id,group_id,request_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE INDEX activity_chat_order ON activity_chat_message(activity_id,created_at);
-- Whole-activity deletion: the immutable/frozen delete guards only yield while an activity_deletion marker exists for that activity.
DROP TRIGGER eligibility_fixed_delete;
CREATE TRIGGER eligibility_fixed_delete BEFORE DELETE ON round_eligibility WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'eligibility immutable'); END;
DROP TRIGGER score_append_only_delete;
CREATE TRIGGER score_append_only_delete BEFORE DELETE ON score_entry WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'score immutable'); END;
DROP TRIGGER classroom_rules_keep;
CREATE TRIGGER classroom_rules_keep BEFORE DELETE ON activity_rules WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) AND (SELECT phase FROM activity WHERE id=OLD.activity_id)<>'prepare' BEGIN SELECT RAISE(ABORT,'classroom policy frozen'); END;
DROP TRIGGER unit_priority_snapshot_immutable_delete;
CREATE TRIGGER unit_priority_snapshot_immutable_delete BEFORE DELETE ON unit_priority_snapshot WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
DROP TRIGGER unit_priority_group_immutable_delete;
CREATE TRIGGER unit_priority_group_immutable_delete BEFORE DELETE ON unit_priority_group WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
DROP TRIGGER automatic_judgment_immutable_delete;
CREATE TRIGGER automatic_judgment_immutable_delete BEFORE DELETE ON automatic_judgment WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
DROP TRIGGER submission_choice_immutable_delete;
CREATE TRIGGER submission_choice_immutable_delete BEFORE DELETE ON submission_choice WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
DROP TRIGGER score_component_entry_immutable_delete;
CREATE TRIGGER score_component_entry_immutable_delete BEFORE DELETE ON score_component_entry WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
DROP TRIGGER question_option_locked_delete;
CREATE TRIGGER question_option_locked_delete BEFORE DELETE ON question_option WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) AND EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
DROP TRIGGER question_key_locked_delete;
CREATE TRIGGER question_key_locked_delete BEFORE DELETE ON question_key WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) AND EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
DROP TRIGGER group_delete_in_prepare;
CREATE TRIGGER group_delete_in_prepare BEFORE DELETE ON activity_group WHEN NOT EXISTS(SELECT 1 FROM activity_deletion WHERE activity_id=OLD.activity_id) AND (SELECT phase FROM activity WHERE id = OLD.activity_id) <> 'prepare' BEGIN SELECT RAISE(ABORT, 'Groups are frozen after preparation'); END;
