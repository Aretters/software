import type Database from 'better-sqlite3'
import { uuid } from '../auth/validation.ts'
import { domainError, teacherProof } from './rules.ts'

/** Child-before-parent order of every table that carries activity_id, derived from the live schema's foreign keys. */
function deletionOrder(db: Database.Database) {
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('schema_migration','activity_deletion')").all() as { name: string }[]).map(t => t.name)
  const scoped = tables.filter(t => (db.pragma(`table_info(${JSON.stringify(t)})`) as { name: string }[]).some(c => c.name === 'activity_id' || c.name === 'owner_activity_id'))
  const parents = new Map(scoped.map(t => [t, new Set((db.pragma(`foreign_key_list(${JSON.stringify(t)})`) as { table: string }[]).map(f => f.table).filter(p => p !== t && scoped.includes(p)))]))
  const order: string[] = [], seen = new Set<string>()
  const visit = (table: string) => {
    if (seen.has(table)) return
    seen.add(table)
    for (const [child, of] of parents) if (of.has(table)) visit(child)
    order.push(table)
  }
  for (const table of scoped) visit(table)
  return order
}

/** 007: permanent deletion by the owner after explicit confirmation. Unknown Google writes keep their protection, so they block deletion. */
export function deleteActivity(db: Database.Database, input: Record<string, unknown>) {
  return db.transaction(() => {
    const id = String(input.id)
    const actor = teacherProof(db, id, input.actor)
    if (!uuid(input.requestId) || typeof input.confirmName !== 'string') return domainError('INVALID_INPUT')
    const activity = db.prepare('SELECT name,spreadsheet_id,sheet_id FROM activity WHERE id=? AND owner_teacher_id=?').get(id, actor.teacherId) as { name: string; spreadsheet_id: string | null; sheet_id: number | null } | undefined
    if (!activity) return domainError('NOT_FOUND')
    if (input.confirmName.trim() !== activity.name) return domainError('CONFIRM_MISMATCH')
    const exportPending = db.prepare("SELECT 1 FROM verified_export WHERE activity_id=? AND status IN ('pending','unknown')").get(id) || db.prepare("SELECT 1 FROM export_attempt WHERE activity_id=? AND status IN ('pending','unknown')").get(id)
    if (exportPending) return domainError('EXPORT_IN_PROGRESS')
    // Activities still preparing that chose this one as their previous source fall back to no priority.
    for (const ref of db.prepare("SELECT r.activity_id AS id FROM activity_rules r JOIN activity a ON a.id=r.activity_id WHERE r.previous_activity_id=? AND a.phase='prepare'").all(id) as { id: string }[]) {
      db.prepare('DELETE FROM previous_group_mapping WHERE activity_id=?').run(ref.id)
      db.prepare("UPDATE activity_rules SET priority_policy='none',previous_activity_id=NULL,previous_auto_match=0,rules_revision=rules_revision+1 WHERE activity_id=?").run(ref.id)
    }
    if (db.prepare("SELECT 1 FROM activity_rules r JOIN activity a ON a.id=r.activity_id WHERE r.previous_activity_id=? AND a.phase<>'prepare'").get(id) || db.prepare('SELECT 1 FROM previous_group_mapping WHERE source_activity_id=? AND activity_id<>?').get(id, id)) return domainError('ACTIVITY_REFERENCED')
    db.prepare('INSERT INTO activity_deletion VALUES (?,?)').run(id, Number(input.time ?? Date.now()))
    // Rows keyed only by an export operation of this activity.
    for (const table of ['verified_export_cell', 'export_audit']) db.prepare(`DELETE FROM ${table} WHERE operation_id IN (SELECT operation_id FROM verified_export WHERE activity_id=?)`).run(id)
    for (const table of deletionOrder(db)) {
      const column = (db.pragma(`table_info(${JSON.stringify(table)})`) as { name: string }[]).some(c => c.name === 'activity_id') ? 'activity_id' : 'owner_activity_id'
      if (table === 'activity') continue
      db.prepare(`DELETE FROM ${JSON.stringify(table)} WHERE ${column}=?`).run(id)
    }
    db.prepare('DELETE FROM activity WHERE id=?').run(id)
    db.prepare('DELETE FROM activity_deletion WHERE activity_id=?').run(id)
    return { deleted: true, activityId: id }
  }).immediate()
}
