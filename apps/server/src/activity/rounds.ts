import type { ClassroomDatabase } from '../db/writer.ts';
import type { Session } from '../auth/session.ts';
import { runOperation } from './operations.ts';
export function changeRound(db: ClassroomDatabase, kind: 'round-open' | 'round-close', data: Record<string, unknown>, actor?: Session) { return runOperation(db, kind, data, actor); }
