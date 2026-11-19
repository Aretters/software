import type { ClassroomDatabase } from '../db/writer.ts';
import type { Session } from '../auth/session.ts';
import { runOperation } from './operations.ts';
import { serverNow } from './clock.ts';
export async function acceptSubmission(db: ClassroomDatabase, id: string, group: string, question: string, answer: string, time: number, wager?: unknown) {
    try {
        return await runOperation<string>(db, 'submit', { id, group, questionNo: question, answer, time, wager });
    }
    catch (error) {
        const code = error instanceof Error ? error.message : '';
        const known: Record<string, string> = { 'DOMAIN:BATCH_REQUIRED':'batch-required', 'DOMAIN:DEADLINE_REACHED':'wrong-phase','DOMAIN:UNIT_ALREADY_SUBMITTED':'duplicate','DOMAIN:INVALID_BATCH':'invalid-wager', 'DOMAIN:WRONG_PHASE': 'wrong-phase', 'DOMAIN:ROUND_CLOSED': 'round-closed', 'DOMAIN:PRIORITY_WAIT': 'priority-wait', 'DOMAIN:INVALID_WAGER': 'invalid-wager', 'DOMAIN:INVALID_QUESTION': 'invalid-question', 'DOMAIN:LEGACY_MODE': 'invalid-wager', 'DOMAIN:FORBIDDEN': 'forbidden' };
        if (known[code])
            return known[code];
        throw error;
    }
}
export function openActivity(db: ClassroomDatabase, id: string, actor?: Session) { return runOperation<boolean>(db, 'start', { id, time: serverNow() }, actor); }
