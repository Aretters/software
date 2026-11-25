import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { uuid } from '../auth/validation.ts'
import { classroomRules, domainError, edition2, studentProof } from './rules.ts'

type Message = { messageId: string; groupName: string; body: string; createdAt: number }

/** 007 student channel: readable and writable only by verified groups of this activity while answering; cleared when the activity ends. */
export function chatPost(db: Database.Database, id: string, data: Record<string, unknown>): Message {
  const group = String(data.group ?? ''), time = Number(data.time ?? Date.now())
  studentProof(db, id, group, data.studentActor)
  if (!edition2(classroomRules(db, id))) return domainError('NOT_FOUND')
  if (!uuid(data.requestId) || typeof data.body !== 'string' || data.body.includes('\0')) return domainError('INVALID_INPUT')
  const body = data.body.trim()
  if (!body || Array.from(body).length > 200) return domainError('INVALID_INPUT')
  const prior = db.prepare('SELECT c.message_id AS messageId,g.display_name AS groupName,c.body,c.created_at AS createdAt FROM activity_chat_message c JOIN activity_group g ON g.activity_id=c.activity_id AND g.id=c.group_id WHERE c.activity_id=? AND c.group_id=? AND c.request_id=?').get(id, group, data.requestId) as Message | undefined
  if (prior) {
    if (prior.body !== body) return domainError('REQUEST_CONFLICT')
    return prior
  }
  if ((db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as { phase: string }).phase !== 'answer') return domainError('CHAT_CLOSED')
  const count = db.prepare('SELECT COUNT(*) AS n FROM activity_chat_message WHERE activity_id=?').get(id) as { n: number }
  if (count.n >= 2000) return domainError('CHAT_FULL')
  const messageId = randomUUID()
  db.prepare('INSERT INTO activity_chat_message VALUES (?,?,?,?,?,?)').run(messageId, id, group, data.requestId, body, time)
  const groupName = (db.prepare('SELECT display_name FROM activity_group WHERE activity_id=? AND id=?').get(id, group) as { display_name: string }).display_name
  return { messageId, groupName, body, createdAt: time }
}

export function chatList(db: Database.Database, id: string, query: Record<string, unknown>) {
  if (Object.keys(query).some(k => k !== 'after')) return domainError('INVALID_QUERY')
  const phase = (db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as { phase: string }).phase
  const after = query.after === undefined ? undefined : typeof query.after === 'string' && uuid(query.after) ? db.prepare('SELECT created_at AS t,message_id AS m FROM activity_chat_message WHERE activity_id=? AND message_id=?').get(id, query.after) as { t: number; m: string } | undefined : domainError('INVALID_QUERY')
  const messages = db.prepare(`SELECT c.message_id AS messageId,g.display_name AS groupName,c.body,c.created_at AS createdAt FROM activity_chat_message c JOIN activity_group g ON g.activity_id=c.activity_id AND g.id=c.group_id
    WHERE c.activity_id=? AND (? IS NULL OR c.created_at>? OR (c.created_at=? AND c.message_id>?)) ORDER BY c.created_at,c.message_id LIMIT 200`).all(id, after?.t ?? null, after?.t ?? 0, after?.t ?? 0, after?.m ?? '') as Message[]
  return { open: phase === 'answer', messages }
}
