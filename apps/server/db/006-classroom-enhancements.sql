-- 006: explicitly opted-in classroom-v1 only. Earlier released SQL stays immutable.
CREATE TABLE question_rebuild_006 (
 activity_id TEXT NOT NULL REFERENCES activity(id),question_no TEXT NOT NULL,
 main_no TEXT NOT NULL CHECK(main_no GLOB '[1-9]*' AND main_no NOT GLOB '*[^0-9]*'),
 sub_no TEXT CHECK(sub_no GLOB '[1-9]*' AND sub_no NOT GLOB '*[^0-9]*'),
 sheet_id INTEGER CHECK(sheet_id>=0),target_row INTEGER CHECK(target_row>=0),target_col INTEGER CHECK(target_col>=0),baseline_cell TEXT,
 CHECK((sheet_id IS NULL AND target_row IS NULL AND target_col IS NULL) OR (sheet_id IS NOT NULL AND target_row IS NOT NULL AND target_col IS NOT NULL)),
 CHECK(question_no=CASE WHEN sub_no IS NULL THEN main_no ELSE main_no||'（'||sub_no||'）' END),
 PRIMARY KEY(activity_id,question_no),UNIQUE(activity_id,sheet_id,target_row,target_col)
) STRICT;
INSERT INTO question_rebuild_006 SELECT activity_id,question_no,main_no,sub_no,sheet_id,target_row,target_col,baseline_cell FROM question;
DROP TABLE question;
ALTER TABLE question_rebuild_006 RENAME TO question;
CREATE TRIGGER question_version_init AFTER INSERT ON question BEGIN INSERT INTO question_submission_version VALUES(NEW.activity_id,NEW.question_no,0); END;
CREATE TABLE activity_rules (
 activity_id TEXT PRIMARY KEY REFERENCES activity(id),rules_version TEXT NOT NULL DEFAULT 'classroom-v1' CHECK(rules_version='classroom-v1'),
 opening_mode TEXT NOT NULL DEFAULT 'sequential' CHECK(opening_mode IN ('sequential','all')),
 scoring_policy TEXT NOT NULL DEFAULT 'wager-speed-v1' CHECK(scoring_policy='wager-speed-v1'),
 priority_policy TEXT NOT NULL DEFAULT 'lowest-current' CHECK(priority_policy IN ('lowest-current','previous-final','none')),
 previous_activity_id TEXT REFERENCES activity(id),public_scores_enabled INTEGER NOT NULL DEFAULT 0 CHECK(public_scores_enabled IN (0,1)),
 live_sheet_enabled INTEGER NOT NULL DEFAULT 0 CHECK(live_sheet_enabled IN (0,1)),rules_revision INTEGER NOT NULL DEFAULT 0 CHECK(rules_revision>=0),frozen_at INTEGER,
 public_version INTEGER NOT NULL DEFAULT 0 CHECK(public_version>=0),
 CHECK((opening_mode='sequential' AND priority_policy='lowest-current') OR (opening_mode='all' AND priority_policy IN ('previous-final','none'))),
 CHECK((priority_policy='previous-final' AND previous_activity_id IS NOT NULL) OR (priority_policy<>'previous-final' AND previous_activity_id IS NULL))
) STRICT;
CREATE TRIGGER classroom_rules_new BEFORE INSERT ON activity_rules WHEN NOT EXISTS(SELECT 1 FROM activity WHERE id=NEW.activity_id AND phase='prepare' AND mode='scoring-priority' AND bonus_profile='extended') BEGIN SELECT RAISE(ABORT,'classroom rules require a new extended activity'); END;
CREATE TRIGGER classroom_rules_frozen BEFORE UPDATE OF rules_version,opening_mode,scoring_policy,priority_policy,previous_activity_id,public_scores_enabled,live_sheet_enabled,rules_revision ON activity_rules WHEN (SELECT phase FROM activity WHERE id=OLD.activity_id)<>'prepare' BEGIN SELECT RAISE(ABORT,'classroom policy frozen'); END;
CREATE TRIGGER classroom_rules_keep BEFORE DELETE ON activity_rules WHEN (SELECT phase FROM activity WHERE id=OLD.activity_id)<>'prepare' BEGIN SELECT RAISE(ABORT,'classroom policy frozen'); END;
CREATE TRIGGER classroom_activity_policy BEFORE UPDATE OF mode,bonus_profile ON activity WHEN EXISTS(SELECT 1 FROM activity_rules WHERE activity_id=OLD.id) AND (NEW.mode<>'scoring-priority' OR NEW.bonus_profile<>'extended') BEGIN SELECT RAISE(ABORT,'classroom policy frozen'); END;
CREATE TABLE previous_group_mapping (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,source_activity_id TEXT NOT NULL,source_group_id TEXT NOT NULL,source_result_revision INTEGER NOT NULL CHECK(source_result_revision>=0),final_total INTEGER NOT NULL,
 PRIMARY KEY(activity_id,group_id),UNIQUE(activity_id,source_activity_id,source_group_id),
 FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id),FOREIGN KEY(source_activity_id,source_group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE TABLE question_definition (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal>=0),content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 2000),
 kind TEXT NOT NULL CHECK(kind IN ('short','single-choice')),reference_answer TEXT CHECK(reference_answer IS NULL OR length(reference_answer)<=2000),
 definition_revision INTEGER NOT NULL DEFAULT 0 CHECK(definition_revision>=0),locked_at INTEGER,
 PRIMARY KEY(activity_id,question_no),UNIQUE(activity_id,ordinal),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no)
) STRICT;
CREATE TABLE question_option (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,option_id TEXT NOT NULL,ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 7),text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 200),
 PRIMARY KEY(activity_id,question_no,option_id),UNIQUE(activity_id,question_no,ordinal),UNIQUE(activity_id,question_no,text),
 FOREIGN KEY(activity_id,question_no) REFERENCES question_definition(activity_id,question_no)
) STRICT;
CREATE TABLE question_key (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,correct_option_id TEXT NOT NULL,
 PRIMARY KEY(activity_id,question_no),FOREIGN KEY(activity_id,question_no,correct_option_id) REFERENCES question_option(activity_id,question_no,option_id)
) STRICT;
CREATE TABLE unit_priority_snapshot (
 activity_id TEXT NOT NULL,unit_id TEXT NOT NULL,source TEXT NOT NULL CHECK(source IN ('current','previous','none')),score_basis_version INTEGER NOT NULL CHECK(score_basis_version>=0),lowest_total INTEGER,
 opened_at INTEGER NOT NULL,priority_until INTEGER NOT NULL CHECK(priority_until=opened_at+3000),PRIMARY KEY(activity_id,unit_id),FOREIGN KEY(activity_id,unit_id) REFERENCES question_unit(activity_id,id)
) STRICT;
CREATE TABLE unit_priority_group (
 activity_id TEXT NOT NULL,unit_id TEXT NOT NULL,group_id TEXT NOT NULL,PRIMARY KEY(activity_id,unit_id,group_id),
 FOREIGN KEY(activity_id,unit_id) REFERENCES unit_priority_snapshot(activity_id,unit_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
DROP INDEX one_open_unit;
CREATE INDEX open_units ON question_unit(activity_id,status);
DROP TRIGGER group_create_in_prepare;
CREATE TRIGGER group_create_in_prepare BEFORE INSERT ON activity_group WHEN (SELECT phase FROM activity WHERE id=NEW.activity_id)<>'prepare' AND NOT EXISTS(SELECT 1 FROM activity a JOIN activity_rules r ON r.activity_id=a.id WHERE a.id=NEW.activity_id AND a.phase='answer') BEGIN SELECT RAISE(ABORT,'Groups are frozen after preparation'); END;
CREATE TABLE group_credential (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,scrypt_hash TEXT NOT NULL,credential_revision INTEGER NOT NULL DEFAULT 1 CHECK(credential_revision>=1),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,reset_by_teacher_id TEXT REFERENCES teacher(id),
 PRIMARY KEY(activity_id,group_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE TABLE student_session_guard (
 token_hash TEXT PRIMARY KEY REFERENCES session(token_hash) ON DELETE CASCADE,credential_revision INTEGER NOT NULL CHECK(credential_revision>=1),local_generation TEXT NOT NULL
) STRICT;
CREATE TABLE submission_choice (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,option_id TEXT NOT NULL,
 PRIMARY KEY(activity_id,group_id,question_no),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no),FOREIGN KEY(activity_id,question_no,option_id) REFERENCES question_option(activity_id,question_no,option_id)
) STRICT;
CREATE TABLE automatic_judgment (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,definition_revision INTEGER NOT NULL CHECK(definition_revision>=0),original_status TEXT NOT NULL CHECK(original_status IN ('correct','incorrect')),created_at INTEGER NOT NULL,
 PRIMARY KEY(activity_id,group_id,question_no),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE score_component_state (
 activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,wager_score INTEGER NOT NULL DEFAULT 0 CHECK(wager_score BETWEEN -3 AND 3),speed_score INTEGER NOT NULL DEFAULT 0 CHECK(speed_score IN (0,1,2,4)),
 speed_rank INTEGER CHECK(speed_rank>0),provisional_reason TEXT,score_revision INTEGER NOT NULL DEFAULT 0 CHECK(score_revision>=0),result_revision INTEGER NOT NULL DEFAULT 0 CHECK(result_revision>=0),
 PRIMARY KEY(activity_id,group_id,question_no),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE score_component_entry (
 entry_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,component TEXT NOT NULL CHECK(component IN ('wager','speed')),score_revision INTEGER NOT NULL CHECK(score_revision>0),delta INTEGER NOT NULL CHECK(delta<>0),operation_id TEXT NOT NULL,cause TEXT NOT NULL CHECK(cause IN ('judgment','batch','undo','auto-publish')),created_at INTEGER NOT NULL,
 UNIQUE(activity_id,group_id,question_no,score_revision,component),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE published_unit_state (
 activity_id TEXT NOT NULL,unit_id TEXT NOT NULL,published_revision INTEGER NOT NULL CHECK(published_revision>=1),published_at INTEGER NOT NULL,
 PRIMARY KEY(activity_id,unit_id),FOREIGN KEY(activity_id,unit_id) REFERENCES question_unit(activity_id,id)
) STRICT;
CREATE TABLE grading_batch (
 batch_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL REFERENCES activity(id),owner_teacher_id TEXT NOT NULL REFERENCES teacher(id),request_id TEXT NOT NULL,payload_digest TEXT NOT NULL,question_no TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('applied','undone')),
 result_revision_before INTEGER NOT NULL CHECK(result_revision_before>=0),result_revision_after INTEGER NOT NULL CHECK(result_revision_after>=result_revision_before),created_at INTEGER NOT NULL,undone_at INTEGER,
 UNIQUE(activity_id,request_id),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no)
) STRICT;
CREATE TABLE grading_batch_item (
 batch_id TEXT NOT NULL REFERENCES grading_batch(batch_id),activity_id TEXT NOT NULL,group_id TEXT NOT NULL,question_no TEXT NOT NULL,
 before_status TEXT NOT NULL CHECK(before_status IN ('pending','correct','incorrect')),before_revision INTEGER NOT NULL CHECK(before_revision>=0),after_status TEXT NOT NULL CHECK(after_status IN ('pending','correct','incorrect')),after_revision INTEGER NOT NULL CHECK(after_revision>=before_revision),
 PRIMARY KEY(batch_id,activity_id,group_id,question_no),FOREIGN KEY(activity_id,group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE google_identity (id TEXT PRIMARY KEY,provider TEXT NOT NULL DEFAULT 'google' CHECK(provider='google'),sub TEXT NOT NULL,display_name TEXT,created_at INTEGER NOT NULL,UNIQUE(provider,sub)) STRICT;
CREATE TABLE teacher_identity (teacher_id TEXT NOT NULL UNIQUE REFERENCES teacher(id),identity_id TEXT NOT NULL UNIQUE REFERENCES google_identity(id),linked_at INTEGER NOT NULL) STRICT;
CREATE TABLE identity_membership (
 membership_id TEXT PRIMARY KEY,identity_id TEXT NOT NULL REFERENCES google_identity(id),activity_id TEXT NOT NULL,group_id TEXT NOT NULL,verified_at INTEGER NOT NULL,verified_credential_revision INTEGER NOT NULL CHECK(verified_credential_revision>=1),revoked_at INTEGER,
 UNIQUE(identity_id,activity_id,group_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
CREATE TABLE history_session (token_hash TEXT PRIMARY KEY,identity_id TEXT NOT NULL REFERENCES google_identity(id),role TEXT NOT NULL CHECK(role IN ('teacher','student')),expires_at INTEGER NOT NULL,revoked_at INTEGER) STRICT;
CREATE TABLE display_selection (
 activity_id TEXT NOT NULL,question_no TEXT NOT NULL,source_group_id TEXT,desired_value_json TEXT NOT NULL CHECK(json_valid(desired_value_json)),desired_revision INTEGER NOT NULL DEFAULT 0 CHECK(desired_revision>=0),formal_result_revision INTEGER NOT NULL DEFAULT 0 CHECK(formal_result_revision>=0),
 provisional_marker INTEGER NOT NULL DEFAULT 1 CHECK(provisional_marker IN (0,1)),state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','synced','blocked-capacity','blocked-auth','blocked-unknown','disabled')),last_verified_revision INTEGER CHECK(last_verified_revision>=0),last_verified_json TEXT CHECK(last_verified_json IS NULL OR json_valid(last_verified_json)),
 PRIMARY KEY(activity_id,question_no),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no),FOREIGN KEY(activity_id,source_group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TABLE display_outbox (
 activity_id TEXT NOT NULL REFERENCES activity(id),spreadsheet_id TEXT NOT NULL,sheet_id INTEGER NOT NULL CHECK(sheet_id>=0),desired_generation INTEGER NOT NULL DEFAULT 0 CHECK(desired_generation>=0),processed_generation INTEGER NOT NULL DEFAULT 0 CHECK(processed_generation BETWEEN 0 AND desired_generation),next_attempt_at INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL DEFAULT 'idle' CHECK(state IN ('waiting','running','blocked','idle')),
 PRIMARY KEY(activity_id,spreadsheet_id,sheet_id)
) STRICT;
ALTER TABLE verified_export ADD COLUMN purpose TEXT NOT NULL DEFAULT 'formal' CHECK(purpose IN ('display','formal'));
ALTER TABLE verified_export ADD COLUMN selection_revision INTEGER;
ALTER TABLE verified_export ADD COLUMN display_generation INTEGER CHECK(display_generation>=0);
ALTER TABLE verified_export ADD COLUMN publication_version INTEGER CHECK(publication_version>=0);
CREATE TABLE display_plan_item (
 operation_id TEXT NOT NULL REFERENCES verified_export(operation_id),activity_id TEXT NOT NULL,question_no TEXT NOT NULL,spreadsheet_id TEXT NOT NULL,sheet_id INTEGER NOT NULL CHECK(sheet_id>=0),target_row INTEGER NOT NULL CHECK(target_row>=0),target_col INTEGER NOT NULL CHECK(target_col>=0),expected_desired_revision INTEGER NOT NULL CHECK(expected_desired_revision>=0),source_group_id TEXT,
 typed_before_json TEXT NOT NULL CHECK(json_valid(typed_before_json)),typed_expected_json TEXT NOT NULL CHECK(json_valid(typed_expected_json)),provisional_marker INTEGER NOT NULL CHECK(provisional_marker IN (0,1)),verified_value_json TEXT CHECK(verified_value_json IS NULL OR json_valid(verified_value_json)),verified_at INTEGER,
 PRIMARY KEY(operation_id,question_no),UNIQUE(operation_id,sheet_id,target_row,target_col),FOREIGN KEY(activity_id,question_no) REFERENCES question(activity_id,question_no),FOREIGN KEY(activity_id,source_group_id,question_no) REFERENCES submission(activity_id,group_id,question_no)
) STRICT;
CREATE TRIGGER display_plan_fixed BEFORE UPDATE OF operation_id,activity_id,question_no,spreadsheet_id,sheet_id,target_row,target_col,expected_desired_revision,source_group_id,typed_before_json,typed_expected_json,provisional_marker ON display_plan_item BEGIN SELECT RAISE(ABORT,'display plan immutable'); END;
CREATE TABLE sheet_destination_reservation (
 spreadsheet_id TEXT NOT NULL,sheet_id INTEGER NOT NULL CHECK(sheet_id>=0),owner_activity_id TEXT NOT NULL REFERENCES activity(id),reservation_revision INTEGER NOT NULL CHECK(reservation_revision>=0),enabled_at INTEGER NOT NULL,released_at INTEGER,
 PRIMARY KEY(spreadsheet_id,sheet_id)
) STRICT;
CREATE TABLE sheet_destination_blocker (
 spreadsheet_id TEXT NOT NULL,sheet_id INTEGER NOT NULL CHECK(sheet_id>=0),source_kind TEXT NOT NULL CHECK(source_kind IN ('verified_export','export_attempt')),source_id TEXT NOT NULL,reason TEXT NOT NULL CHECK(reason IN ('pending','unknown')),
 PRIMARY KEY(spreadsheet_id,sheet_id,source_kind,source_id)
) STRICT;
CREATE TRIGGER blocker_source BEFORE INSERT ON sheet_destination_blocker WHEN NOT (
 (NEW.source_kind='verified_export' AND EXISTS(SELECT 1 FROM verified_export e JOIN activity a ON a.id=e.activity_id WHERE e.operation_id=NEW.source_id AND e.status IN ('pending','unknown') AND a.spreadsheet_id=NEW.spreadsheet_id AND a.sheet_id=NEW.sheet_id)) OR
 (NEW.source_kind='export_attempt' AND EXISTS(SELECT 1 FROM export_attempt e JOIN activity a ON a.id=e.activity_id WHERE e.id=NEW.source_id AND e.status IN ('pending','unknown') AND a.spreadsheet_id=NEW.spreadsheet_id AND a.sheet_id=NEW.sheet_id))
) BEGIN SELECT RAISE(ABORT,'unknown destination blocker'); END;
INSERT INTO sheet_destination_blocker SELECT a.spreadsheet_id,a.sheet_id,'verified_export',e.operation_id,e.status FROM verified_export e JOIN activity a ON a.id=e.activity_id WHERE e.status IN ('pending','unknown') AND a.spreadsheet_id IS NOT NULL AND a.sheet_id IS NOT NULL;
INSERT INTO sheet_destination_blocker SELECT a.spreadsheet_id,a.sheet_id,'export_attempt',e.id,e.status FROM export_attempt e JOIN activity a ON a.id=e.activity_id WHERE e.status IN ('pending','unknown') AND a.spreadsheet_id IS NOT NULL AND a.sheet_id IS NOT NULL;
CREATE TRIGGER classroom_one_open_insert BEFORE INSERT ON question_unit WHEN NEW.status='open' AND NOT EXISTS(SELECT 1 FROM activity_rules WHERE activity_id=NEW.activity_id AND opening_mode='all') AND EXISTS(SELECT 1 FROM question_unit WHERE activity_id=NEW.activity_id AND status='open' AND id<>NEW.id) BEGIN SELECT RAISE(ABORT,'one open unit'); END;
CREATE TRIGGER classroom_one_open_update BEFORE UPDATE ON question_unit WHEN NEW.status='open' AND NOT EXISTS(SELECT 1 FROM activity_rules WHERE activity_id=NEW.activity_id AND opening_mode='all') AND EXISTS(SELECT 1 FROM question_unit WHERE activity_id=NEW.activity_id AND status='open' AND id<>NEW.id) BEGIN SELECT RAISE(ABORT,'one open unit'); END;
CREATE TRIGGER unit_priority_snapshot_immutable_update BEFORE UPDATE ON unit_priority_snapshot BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER unit_priority_snapshot_immutable_delete BEFORE DELETE ON unit_priority_snapshot BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER unit_priority_group_immutable_update BEFORE UPDATE ON unit_priority_group BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER unit_priority_group_immutable_delete BEFORE DELETE ON unit_priority_group BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER automatic_judgment_immutable_update BEFORE UPDATE ON automatic_judgment BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER automatic_judgment_immutable_delete BEFORE DELETE ON automatic_judgment BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER submission_choice_immutable_update BEFORE UPDATE ON submission_choice BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER submission_choice_immutable_delete BEFORE DELETE ON submission_choice BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER score_component_entry_immutable_update BEFORE UPDATE ON score_component_entry BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER score_component_entry_immutable_delete BEFORE DELETE ON score_component_entry BEGIN SELECT RAISE(ABORT,'immutable classroom record'); END;
CREATE TRIGGER question_option_locked_insert BEFORE INSERT ON question_option WHEN EXISTS(SELECT 1 FROM activity WHERE id=NEW.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_option_locked_update BEFORE UPDATE ON question_option WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_option_locked_delete BEFORE DELETE ON question_option WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_key_locked_insert BEFORE INSERT ON question_key WHEN EXISTS(SELECT 1 FROM activity WHERE id=NEW.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_key_locked_update BEFORE UPDATE ON question_key WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_key_locked_delete BEFORE DELETE ON question_key WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_definition_locked BEFORE UPDATE OF content,kind,ordinal ON question_definition WHEN EXISTS(SELECT 1 FROM activity WHERE id=OLD.activity_id AND phase<>'prepare') BEGIN SELECT RAISE(ABORT,'question definition frozen'); END;
CREATE TRIGGER question_count_bound BEFORE INSERT ON question WHEN EXISTS(SELECT 1 FROM activity_rules WHERE activity_id=NEW.activity_id) AND (SELECT COUNT(*) FROM question WHERE activity_id=NEW.activity_id)>=500 BEGIN SELECT RAISE(ABORT,'question limit'); END;
CREATE TRIGGER blocker_identity_fixed BEFORE UPDATE OF spreadsheet_id,sheet_id,source_kind,source_id ON sheet_destination_blocker BEGIN SELECT RAISE(ABORT,'destination blocker identity immutable'); END;
CREATE TRIGGER classroom_rules_identity_fixed BEFORE UPDATE OF activity_id ON activity_rules BEGIN SELECT RAISE(ABORT,'classroom activity identity immutable'); END;
