CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  activity_code TEXT NOT NULL CHECK (length(activity_code) = 6 AND activity_code NOT GLOB '*[^0-9]*'),
  phase TEXT NOT NULL DEFAULT 'prepare' CHECK (phase IN ('prepare', 'answer', 'results')),
  revision INTEGER NOT NULL DEFAULT 0,
  spreadsheet_id TEXT,
  sheet_id INTEGER,
  sheet_title TEXT,
  import_fingerprint TEXT,
  next_receipt_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_receipt_seq > 0),
  opened_at INTEGER,
  closed_at INTEGER,
  end_seq INTEGER
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS open_activity_code ON activity(activity_code) WHERE phase = 'prepare';

CREATE TRIGGER IF NOT EXISTS initial_activity_phase BEFORE INSERT ON activity
WHEN NEW.phase <> 'prepare'
BEGIN
  SELECT RAISE(ABORT, 'Activity must start in preparation');
END;

CREATE TRIGGER IF NOT EXISTS activity_phase_order BEFORE UPDATE OF phase ON activity
WHEN NEW.phase <> OLD.phase AND NOT (
  (OLD.phase = 'prepare' AND NEW.phase = 'answer') OR
  (OLD.phase = 'answer' AND NEW.phase = 'results')
)
BEGIN
  SELECT RAISE(ABORT, 'Invalid activity phase transition');
END;

CREATE TABLE IF NOT EXISTS activity_group (
  activity_id TEXT NOT NULL REFERENCES activity(id),
  id TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  normalized_name TEXT NOT NULL CHECK (length(normalized_name) > 0),
  PRIMARY KEY (activity_id, id),
  UNIQUE (activity_id, normalized_name)
) STRICT;

CREATE TRIGGER IF NOT EXISTS group_create_in_prepare BEFORE INSERT ON activity_group
WHEN (SELECT phase FROM activity WHERE id = NEW.activity_id) <> 'prepare'
BEGIN
  SELECT RAISE(ABORT, 'Groups are frozen after preparation');
END;

CREATE TRIGGER IF NOT EXISTS group_update_in_prepare BEFORE UPDATE ON activity_group
WHEN (SELECT phase FROM activity WHERE id = OLD.activity_id) <> 'prepare'
  OR (SELECT phase FROM activity WHERE id = NEW.activity_id) <> 'prepare'
BEGIN
  SELECT RAISE(ABORT, 'Groups are frozen after preparation');
END;

CREATE TRIGGER IF NOT EXISTS group_delete_in_prepare BEFORE DELETE ON activity_group
WHEN (SELECT phase FROM activity WHERE id = OLD.activity_id) <> 'prepare'
BEGIN
  SELECT RAISE(ABORT, 'Groups are frozen after preparation');
END;

CREATE TABLE IF NOT EXISTS session (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^a-f0-9]*'),
  role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
  expires_at INTEGER NOT NULL CHECK (expires_at > 0),
  activity_id TEXT,
  group_id TEXT,
  CHECK ((role = 'teacher' AND activity_id IS NULL AND group_id IS NULL)
    OR (role = 'student' AND activity_id IS NOT NULL AND group_id IS NOT NULL)),
  FOREIGN KEY (activity_id, group_id) REFERENCES activity_group(activity_id, id)
) STRICT;

CREATE TABLE IF NOT EXISTS question (
  activity_id TEXT NOT NULL REFERENCES activity(id),
  question_no TEXT NOT NULL,
  main_no TEXT NOT NULL CHECK (main_no GLOB '[1-9]*' AND main_no NOT GLOB '*[^0-9]*'),
  sub_no TEXT CHECK (sub_no GLOB '[1-9]*' AND sub_no NOT GLOB '*[^0-9]*'),
  sheet_id INTEGER NOT NULL CHECK (sheet_id >= 0),
  target_row INTEGER NOT NULL CHECK (target_row >= 0),
  target_col INTEGER NOT NULL CHECK (target_col >= 0),
  baseline_cell TEXT,
  CHECK (question_no = CASE WHEN sub_no IS NULL THEN main_no ELSE main_no || '（' || sub_no || '）' END),
  PRIMARY KEY (activity_id, question_no),
  UNIQUE (activity_id, sheet_id, target_row, target_col)
) STRICT;

CREATE TABLE IF NOT EXISTS submission (
  activity_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  question_no TEXT NOT NULL,
  answer_text TEXT NOT NULL CHECK (length(trim(answer_text)) BETWEEN 1 AND 512),
  received_at INTEGER NOT NULL,
  receipt_seq INTEGER NOT NULL CHECK (receipt_seq > 0),
  PRIMARY KEY (activity_id, group_id, question_no),
  UNIQUE (activity_id, receipt_seq),
  FOREIGN KEY (activity_id, group_id) REFERENCES activity_group(activity_id, id),
  FOREIGN KEY (activity_id, question_no) REFERENCES question(activity_id, question_no)
) STRICT;

CREATE TABLE IF NOT EXISTS export_attempt (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activity(id),
  target_plan_digest TEXT NOT NULL,
  attempted_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed', 'unknown'))
) STRICT;
