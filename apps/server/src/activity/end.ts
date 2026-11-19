import type { ClassroomDatabase } from '../db/writer.ts';
import type { Session } from '../auth/session.ts';
import { runOperation } from './operations.ts';
import { serverNow } from './clock.ts';
export function closeActivity(db: ClassroomDatabase, id: string, actor?: Session) { return runOperation<boolean>(db, 'end', { id, time: serverNow() }, actor); }
