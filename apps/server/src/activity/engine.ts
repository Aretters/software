import {legacyExportState} from '../sheets/write-coordinator.ts';
import { exportState } from '../sheets/export-state.ts';
import { classroomRules } from './rules.ts';
import { teachingOperation } from './teaching-engine.ts';
import { deleteActivity } from './activity-delete.ts';
import { bonusOperation } from './units.ts';
import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
type Activity = {
    id: string;
    mode: string;
    phase: string;
    bonus_profile: string;
    owner_teacher_id: string | null;
    next_receipt_seq: number;
};
type Round = {
    question_no: string;
    ordinal: number;
    status: string;
    opened_at: number | null;
    priority_until: number | null;
    closed_at: number | null;
    revision: number;
};
type Input = {
    id: string;
    time?: number;
    questionNo?: string;
    group?: string;
    answer?: string;
    wager?: unknown;
    expectedRevision?: number;
    requestId?: string;
    status?: string;
    actor?: {
        teacher_id?: string;
        token_hash?: string;
    };
};
const bad = (code: string): never => { throw new Error('DOMAIN:' + code); };
export function scoringOperation(db: Database.Database, kind: string, raw: Record<string, unknown>): unknown {
    if (kind === 'activity-delete') return deleteActivity(db, raw);
    if (classroomRules(db, String(raw.id))) return teachingOperation(db, kind, raw);
    const data = raw as Input;
    return db.transaction(() => {
        const activity = db.prepare('SELECT * FROM activity WHERE id=?').get(data.id) as Activity | undefined;
        if (!activity)
            bad('NOT_FOUND');
        const a = activity!;
        if (data.actor) {
            const actor = data.actor;
            const valid = db.prepare("SELECT 1 FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.teacher_id=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(actor.token_hash ?? '', actor.teacher_id ?? '', Date.now());
            if (!valid)
                bad('LOGIN_REQUIRED');
            if (a.owner_teacher_id !== actor.teacher_id)
                bad('NOT_FOUND');
        }
        const time = data.time ?? Date.now();
        if(kind.startsWith('legacy-export-'))return legacyExportState(db,kind,raw);
        if(kind.startsWith('export-'))return exportState(db,kind,{...raw,teacherId:data.actor?.teacher_id??raw.teacherId});
        if(a.bonus_profile==='extended' && kind!=='judge') {
            if(kind==='round-open'||kind==='round-close'){
                const unit=db.prepare('SELECT u.id,u.kind FROM question_unit u JOIN unit_membership m ON m.activity_id=u.activity_id AND m.unit_id=u.id WHERE m.activity_id=? AND m.question_no=?').get(data.id,data.questionNo??'') as {id:string;kind:string}|undefined;
                if(!unit||unit.kind!=='single')bad('BATCH_REQUIRED');
                const value=bonusOperation(db,kind==='round-open'?'unit-open':'unit-close',{...raw,unitId:unit!.id,time}) as {status:string;revision:number;opened_at:number|null;priority_until:number|null;closed_at:number|null};
                return {questionNo:data.questionNo,status:value.status,revision:value.revision,openedAt:value.opened_at,priorityUntil:value.priority_until,closedAt:value.closed_at};
            }
            if(kind==='submit') {
                const unit=db.prepare('SELECT u.id,u.kind FROM question_unit u JOIN unit_membership m ON m.activity_id=u.activity_id AND m.unit_id=u.id WHERE m.activity_id=? AND m.question_no=?').get(data.id,data.questionNo??'') as {id:string;kind:string}|undefined;
                if(!unit || unit.kind!=='single')bad('BATCH_REQUIRED');
                bonusOperation(db,'batch-submit',{...raw,unitId:unit!.id,requestId:randomUUID(),answers:[{questionNo:data.questionNo,answerText:data.answer,wager:data.wager}],time});
                return 'accepted';
            }
            return bonusOperation(db,kind,{...raw,time});
        }

        const round = (q = data.questionNo) => db.prepare('SELECT * FROM question_round WHERE activity_id=? AND question_no=?').get(data.id, q ?? '') as Round | undefined;
        const roundResult = (q: Round) => ({ questionNo: q.question_no, status: q.status, revision: q.revision, openedAt: q.opened_at, priorityUntil: q.priority_until, closedAt: q.closed_at });
        const close = (q: Round) => {
            if (q.status !== 'open')
                return;
            const winner = db.prepare('SELECT group_id FROM submission WHERE activity_id=? AND question_no=? ORDER BY receipt_seq LIMIT 1').get(data.id, q.question_no) as {
                group_id: string;
            } | undefined;
            db.prepare('UPDATE priority_state SET miss_streak=CASE WHEN group_id=? THEN 0 ELSE miss_streak+1 END WHERE activity_id=?').run(winner?.group_id ?? null, data.id);
            db.prepare("UPDATE question_round SET status='closed',closed_at=?,revision=revision+1 WHERE activity_id=? AND question_no=? AND status='open'").run(time, data.id, q.question_no);
        };
        if (kind === 'start') {
            if (a.phase !== 'prepare' || !db.prepare('SELECT 1 FROM question WHERE activity_id=?').get(data.id))
                return false;
            db.prepare("UPDATE activity SET phase='answer',opened_at=?,revision=revision+1 WHERE id=?").run(time, data.id);
            if (a.mode === 'scoring-priority') {
                db.prepare("INSERT INTO question_round(activity_id,question_no,ordinal) SELECT activity_id,question_no,ROW_NUMBER() OVER(ORDER BY target_row,target_col)-1 FROM question WHERE activity_id=?").run(data.id);
                db.prepare('INSERT INTO priority_state(activity_id,group_id) SELECT activity_id,id FROM activity_group WHERE activity_id=?').run(data.id);
            }
            return true;
        }
        if (kind === 'end') {
            if (a.phase !== 'answer')
                return false;
            const current = db.prepare("SELECT * FROM question_round WHERE activity_id=? AND status='open'").get(data.id) as Round | undefined;
            if (current)
                close(current);
            db.prepare("UPDATE activity SET phase='results',closed_at=?,end_seq=next_receipt_seq-1,revision=revision+1 WHERE id=?").run(time, data.id);
            return true;
        }
        if (kind === 'submit') {
            if (a.phase !== 'answer')
                bad('WRONG_PHASE');
            if (!db.prepare('SELECT 1 FROM question WHERE activity_id=? AND question_no=?').get(data.id, data.questionNo ?? ''))
                bad('INVALID_QUESTION');
            if (!db.prepare('SELECT 1 FROM activity_group WHERE activity_id=? AND id=?').get(data.id, data.group ?? ''))
                bad('FORBIDDEN');
            if (a.mode === 'scoring-priority') {
                if (typeof data.wager !== 'number' || !Number.isInteger(data.wager) || data.wager < 0 || data.wager > 3)
                    bad('INVALID_WAGER');
                const q = round();
                if (!q || q.status !== 'open' || time < q.opened_at!)
                    bad('ROUND_CLOSED');
                const eligibility = db.prepare('SELECT eligible FROM round_eligibility WHERE activity_id=? AND question_no=? AND group_id=?').get(data.id, data.questionNo ?? '', data.group ?? '') as {
                    eligible: number;
                } | undefined;
                if (time < q!.priority_until! && !eligibility?.eligible)
                    bad('PRIORITY_WAIT');
            }
            else if (data.wager !== undefined && data.wager !== null)
                bad('LEGACY_MODE');
            if (db.prepare('SELECT 1 FROM submission WHERE activity_id=? AND group_id=? AND question_no=?').get(data.id, data.group ?? '', data.questionNo ?? ''))
                return 'duplicate';
            if (typeof data.answer !== 'string' || !data.answer.trim() || Array.from(data.answer).length > 512 || data.answer.includes('\0'))
                bad('INVALID_ANSWER');
            db.prepare('INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq,wager) VALUES (?,?,?,?,?,?,?)').run(data.id, data.group!, data.questionNo!, data.answer!, time, a.next_receipt_seq, a.mode === 'legacy' ? null : data.wager);
            db.prepare('UPDATE activity SET next_receipt_seq=next_receipt_seq+1,revision=revision+1 WHERE id=?').run(data.id);
            if (a.mode === 'scoring-priority')
                db.prepare('INSERT INTO judgment(activity_id,group_id,question_no) VALUES (?,?,?)').run(data.id, data.group!, data.questionNo!);
            return 'accepted';
        }
        if (a.mode !== 'scoring-priority')
            bad('LEGACY_MODE');
        if (!['round-open', 'round-close', 'judge'].includes(kind))
            bad('INVALID_OPERATION');
        const digest = createHash('sha256').update(JSON.stringify([kind, data.questionNo, data.group ?? null, data.status ?? null, data.expectedRevision])).digest('hex');
        const prior = db.prepare('SELECT digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(data.id, data.requestId ?? '') as {
            digest: string;
            response: string;
        } | undefined;
        if (prior) {
            if (prior.digest !== digest)
                bad('REQUEST_CONFLICT');
            return JSON.parse(prior.response);
        }
        let result: unknown;
        const q = round();
        if (!q)
            bad('NOT_FOUND');
        if (kind === 'judge') {
            if(a.bonus_profile==='extended' && db.prepare('SELECT export_lock FROM activity WHERE id=? AND export_lock IS NOT NULL').get(data.id))bad('EXPORT_IN_PROGRESS');
            if (q!.status !== 'closed')
                bad('ROUND_CLOSED');
            if (!(a.bonus_profile==='extended'?['pending','correct','incorrect']:['correct','incorrect']).includes(data.status ?? ''))
                bad('INVALID_STATUS');
            const submission = db.prepare('SELECT wager FROM submission WHERE activity_id=? AND group_id=? AND question_no=?').get(data.id, data.group ?? '', data.questionNo ?? '') as {
                wager: number;
            } | undefined;
            const judgment = db.prepare('SELECT status,revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no=?').get(data.id, data.group ?? '', data.questionNo ?? '') as {
                status: string;
                revision: number;
            } | undefined;
            if (!submission || !judgment)
                bad('NOT_FOUND');
            let delta = 0, revision = judgment!.revision;
            if (judgment!.status !== data.status) {
                if (judgment!.revision !== data.expectedRevision)
                    bad('VERSION_CONFLICT');
                const contribution = (status: string) => status === 'correct' ? submission!.wager : status === 'incorrect' ? -submission!.wager : 0;
                delta = (contribution(data.status!) - contribution(judgment!.status)) || 0;
                revision++;
                db.prepare('UPDATE judgment SET status=?,revision=? WHERE activity_id=? AND group_id=? AND question_no=?').run(data.status!, revision, data.id, data.group!, data.questionNo!);
                db.prepare('INSERT INTO score_entry(activity_id,group_id,question_no,revision,delta,created_at,request_id) VALUES (?,?,?,?,?,?,?)').run(data.id, data.group!, data.questionNo!, revision, delta, time, data.requestId!);
                db.prepare('UPDATE activity SET revision=revision+1,result_revision=result_revision+1 WHERE id=?').run(data.id);
            }
            const total = db.prepare('SELECT total_score FROM group_score WHERE activity_id=? AND group_id=?').get(data.id, data.group!) as {
                total_score: number;
            };
            result = { revision, totalScore: total.total_score, delta, status: data.status };
        }
        else {
            if (kind === 'round-open' && q!.status === 'closed')
                bad('ROUND_ORDER');
            if ((kind === 'round-close' && q!.status === 'closed') || (kind === 'round-open' && q!.status === 'open'))
                result = roundResult(q!);
            else {
                if (a.phase !== 'answer')
                    bad('WRONG_PHASE');
                if (q!.revision !== data.expectedRevision)
                    bad('VERSION_CONFLICT');
                if (kind === 'round-open') {
                    const earlier = db.prepare("SELECT 1 FROM question_round WHERE activity_id=? AND ordinal<? AND status<>'closed'").get(data.id, q!.ordinal);
                    if (earlier)
                        bad('ROUND_ORDER');
                    db.prepare('INSERT INTO round_eligibility(activity_id,question_no,group_id,eligible) SELECT activity_id,?,group_id,CASE WHEN miss_streak>=3 THEN 1 ELSE 0 END FROM priority_state WHERE activity_id=?').run(data.questionNo!, data.id);
                    const any = db.prepare('SELECT 1 FROM round_eligibility WHERE activity_id=? AND question_no=? AND eligible=1').get(data.id, data.questionNo!);
                    db.prepare("UPDATE question_round SET status='open',opened_at=?,priority_until=?,revision=revision+1 WHERE activity_id=? AND question_no=?").run(time, time + (any ? 3000 : 0), data.id, data.questionNo!);
                    db.prepare('UPDATE priority_state SET miss_streak=0 WHERE activity_id=? AND group_id IN (SELECT group_id FROM round_eligibility WHERE activity_id=? AND question_no=? AND eligible=1)').run(data.id, data.id, data.questionNo!);
                }
                else {
                    if (q!.status !== 'open')
                        bad('ROUND_CLOSED');
                    close(q!);
                }
                db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(data.id);
                result = roundResult(round()!);
            }
        }
        db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(data.id, data.requestId!, kind, digest, JSON.stringify(result));
        return result;
    }).immediate();
}
