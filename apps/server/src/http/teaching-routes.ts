import { createHash } from 'node:crypto'
import type Database from 'better-sqlite3'
import { record, uuid } from '../auth/validation.ts'
import { domainError } from '../activity/rules.ts'

export function commandEnvelope(input: unknown, allowedFields: string[]) {
  const body = record(input, ['requestId', 'expectedRevision', ...allowedFields])
  if (!body || !uuid(body.requestId) || typeof body.expectedRevision !== 'number' || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) return undefined
  return body as Record<string, unknown> & { requestId: string; expectedRevision: number }
}

function canonical(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(canonical)
  if (input && typeof input === 'object') return Object.fromEntries(Object.entries(input).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, canonical(value)]))
  return input
}

/** Never use for password/token intent: those require the environment-key HMAC. */
export function canonicalDigest(input: unknown) {
  return createHash('sha256').update(JSON.stringify(canonical(input))).digest('hex')
}

/** Call only after fresh authorization, inside the command transaction. */
export function replayReceipt(db: Database.Database, activityId: string, requestId: string, operationScope: string, digest: string): unknown | undefined {
  const prior = db.prepare('SELECT kind,digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(activityId, requestId) as { kind: string; digest: string; response: string } | undefined
  if (!prior) return undefined
  if (prior.kind !== operationScope || prior.digest !== digest) return domainError('REQUEST_CONFLICT')
  return JSON.parse(prior.response)
}
