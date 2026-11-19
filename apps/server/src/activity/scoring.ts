import type { ClassroomDatabase } from '../db/writer.ts';
import type { Session } from '../auth/session.ts';
import { runOperation } from './operations.ts';
export function judgeSubmission(db: ClassroomDatabase, data: Record<string, unknown>, actor?: Session) { return runOperation(db, 'judge', data, actor); }
