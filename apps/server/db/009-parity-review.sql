-- 009: second OpenSpec comparison (2026-11-26). Chat messages may be up to 500 characters; earlier released SQL stays immutable.
CREATE TABLE activity_chat_message_009 (
 message_id TEXT PRIMARY KEY,activity_id TEXT NOT NULL REFERENCES activity(id),group_id TEXT NOT NULL,request_id TEXT NOT NULL,
 body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 500),created_at INTEGER NOT NULL,
 UNIQUE(activity_id,group_id,request_id),FOREIGN KEY(activity_id,group_id) REFERENCES activity_group(activity_id,id)
) STRICT;
INSERT INTO activity_chat_message_009 SELECT message_id,activity_id,group_id,request_id,body,created_at FROM activity_chat_message;
DROP INDEX activity_chat_order;
DROP TABLE activity_chat_message;
ALTER TABLE activity_chat_message_009 RENAME TO activity_chat_message;
CREATE INDEX activity_chat_order ON activity_chat_message(activity_id,created_at);
