-- 010: OpenSpec parity limits (2026-11-26). At most 100 questions per classroom activity; existing activities keep what they have.
DROP TRIGGER question_count_bound;
CREATE TRIGGER question_count_bound BEFORE INSERT ON question WHEN EXISTS(SELECT 1 FROM activity_rules WHERE activity_id=NEW.activity_id) AND (SELECT COUNT(*) FROM question WHERE activity_id=NEW.activity_id)>=100 BEGIN SELECT RAISE(ABORT,'question limit'); END;
