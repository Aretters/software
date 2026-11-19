import type { ClassroomDatabase } from '../db/writer.ts'

/** E-11：null 表示不計時，否則為整數 1 至 3600 秒。 */
export function validDuration(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3600)
}

/**
 * 只在準備階段、且為 extended 活動時可設定。開始時由伺服器依此固定 deadline_at（見 units.ts start），
 * 之後換題、重整或重連都不會重設。
 */
export async function setTimer(db: ClassroomDatabase, id: string, durationSeconds: number | null) {
  const [updated, row] = await db.execute<[{ changes: number }, { phase: string; profile: string; durationSeconds: number | null } | undefined]>([
    {
      sql: "UPDATE activity SET duration_seconds=?,revision=revision+1 WHERE id=? AND phase='prepare' AND bonus_profile='extended'",
      params: [durationSeconds, id],
    },
    { sql: 'SELECT phase,bonus_profile AS profile,duration_seconds AS durationSeconds FROM activity WHERE id=?', params: [id], mode: 'get' },
  ], true)
  if (updated.changes === 1) return { ok: true as const, durationSeconds: row?.durationSeconds ?? null }
  return { ok: false as const, reason: row?.profile !== 'extended' ? 'LEGACY_MODE' as const : 'WRONG_PHASE' as const }
}
