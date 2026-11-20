import type { Session } from '../auth/session.ts';
import type { ClassroomDatabase } from '../db/writer.ts';
export type RoundView = {
    questionNo: string;
    ordinal: number;
    status: 'pending' | 'open' | 'closed';
    openedAt: number | null;
    priorityUntil: number | null;
    closedAt: number | null;
    revision: number;
    eligible?: boolean;
    eligibleGroups?: string[];
};
export type ScoredSubmission = {
    groupId?: string;
    questionNo: string;
    answerText: string;
    receivedAt?: number;
    wager?: number | null;
    status?: string;
    revision?: number;
    delta?: number;
};
export type LedgerView = {
    questionNo: string;
    revision: number;
    delta: number;
    createdAt: number;
    groupId?: string;
};
export type UnitView={id:string;kind:string;ordinal:number;status:string;revision:number;openedAt:number|null;priorityUntil:number|null;questionNos:string[];eligible?:boolean};
export type ActivitySnapshot = {
    resolvedResults?:{questionNo:string;state:string;originalFirst:string|null;winner:string|null}[];
    profile?:string; units?:UnitView[]; currentUnit?:UnitView; deadlineAt?:number|null;durationSeconds?:number|null;resultRevision?:number;submissionVersions?:{questionNo:string;submissionRevision:number}[];
    phase: string;
    mode: string;
    questions: string[];
    name?: string;
    activityCode?: string;
    groupName?: string;
    totalScore?: number;
    scoreEntries?: LedgerView[];
    rounds?: RoundView[];
    currentRound?: RoundView;
    groups?: {
        id: string;
        name: string;
        submissions: ScoredSubmission[];
        totalScore?: number;
        missStreak?: number;
    }[];
    submissions?: ScoredSubmission[];
    results?: {
        questionNo: string;
        groupName: string | null;
        answerText: string | null;
    }[];
};
export async function activityView(db: ClassroomDatabase, id: string, session: Session): Promise<ActivitySnapshot | undefined> {
    const teacher = session.role === 'teacher';
    const [active, questions, groups, submissions, results, roundRows, eligibilities, scores, entries, unitRows, submissionVersions] = await db.execute<[
        {
            phase: string;
            mode: string;
            name: string;
            activityCode: string;
            profile:string;deadlineAt:number|null;durationSeconds:number|null;resultRevision:number;
        } | undefined,
        {
            questionNo: string;
        }[],
        {
            id: string;
            name: string;
            missStreak: number;
        }[],
        ScoredSubmission[],
        NonNullable<ActivitySnapshot['results']>,
        RoundView[],
        {
            questionNo: string;
            groupId: string;
            eligible: number;
        }[],
        {
            groupId: string;
            totalScore: number;
        }[],
        LedgerView[],
        (Omit<UnitView,'questionNos'>&{questionNosJson:string})[],
        {questionNo:string;submissionRevision:number}[]
    ]>([
        { sql: `SELECT phase,mode,name,activity_code AS activityCode,bonus_profile AS profile,deadline_at AS deadlineAt,duration_seconds AS durationSeconds,result_revision AS resultRevision FROM activity WHERE id=? AND (?=0 OR owner_teacher_id=?)`, params: [id, Number(teacher), session.teacher_id ?? null], mode: 'get' },
        { sql: 'SELECT question_no AS questionNo FROM question WHERE activity_id=? ORDER BY target_row,target_col', params: [id], mode: 'all' },
        { sql: 'SELECT g.id,g.display_name AS name,COALESCE(p.miss_streak,0) AS missStreak FROM activity_group g LEFT JOIN priority_state p ON p.activity_id=g.activity_id AND p.group_id=g.id WHERE g.activity_id=? AND (? OR g.id=?) ORDER BY g.display_name', params: [id, Number(teacher), session.group_id], mode: 'all' },
        { sql: `SELECT s.group_id AS groupId,s.question_no AS questionNo,s.answer_text AS answerText,s.received_at AS receivedAt,s.wager,COALESCE(j.status,'pending') AS status,COALESCE(j.revision,0) AS revision,
 (SELECT COALESCE(SUM(delta),0) FROM score_entry e WHERE e.activity_id=s.activity_id AND e.group_id=s.group_id AND e.question_no=s.question_no) AS delta
 FROM submission s LEFT JOIN judgment j ON j.activity_id=s.activity_id AND j.group_id=s.group_id AND j.question_no=s.question_no WHERE s.activity_id=? AND (? OR s.group_id=?) ORDER BY s.receipt_seq`, params: [id, Number(teacher), session.group_id], mode: 'all' },
        { sql: `SELECT q.question_no AS questionNo,g.display_name AS groupName,s.answer_text AS answerText FROM question q JOIN activity a ON a.id=q.activity_id AND a.phase='results'
 LEFT JOIN submission s ON s.activity_id=q.activity_id AND s.receipt_seq=(SELECT MIN(receipt_seq) FROM submission WHERE activity_id=q.activity_id AND question_no=q.question_no)
 LEFT JOIN activity_group g ON g.activity_id=q.activity_id AND g.id=s.group_id WHERE q.activity_id=? ORDER BY q.target_row,q.target_col`, params: [id], mode: 'all' },
        { sql: 'SELECT question_no AS questionNo,ordinal,status,opened_at AS openedAt,priority_until AS priorityUntil,closed_at AS closedAt,revision FROM question_round WHERE activity_id=? ORDER BY ordinal', params: [id], mode: 'all' },
        { sql: 'SELECT question_no AS questionNo,group_id AS groupId,eligible FROM round_eligibility WHERE activity_id=? AND (? OR group_id=?)', params: [id, Number(teacher), session.group_id], mode: 'all' },
        { sql: 'SELECT group_id AS groupId,total_score AS totalScore FROM group_score WHERE activity_id=? AND (? OR group_id=?)', params: [id, Number(teacher), session.group_id], mode: 'all' },
        { sql: 'SELECT group_id AS groupId,question_no AS questionNo,revision,delta,created_at AS createdAt FROM score_entry WHERE activity_id=? AND (? OR group_id=?) ORDER BY created_at,question_no,revision', params: [id, Number(teacher), session.group_id], mode: 'all' },
        {sql:`SELECT u.id,u.kind,u.ordinal,u.status,u.revision,u.opened_at AS openedAt,u.priority_until AS priorityUntil,(SELECT json_group_array(question_no) FROM (SELECT question_no FROM unit_membership WHERE activity_id=u.activity_id AND unit_id=u.id ORDER BY ordinal)) AS questionNosJson FROM question_unit u WHERE u.activity_id=? ORDER BY u.ordinal`,params:[id],mode:'all'},
        {sql:'SELECT question_no AS questionNo,submission_revision AS submissionRevision FROM question_submission_version WHERE activity_id=? AND ? ORDER BY question_no',params:[id,Number(teacher)],mode:'all'},
    ], true);
    if (!active)
        return undefined;
    if (!teacher && session.activity_id !== id)
        return undefined;
    const scoring = active.mode === 'scoring-priority';
    const rounds = roundRows.map(q => ({ ...q, ...(teacher ? { eligibleGroups: eligibilities.filter(e => e.questionNo === q.questionNo && e.eligible).map(e => e.groupId) } : { eligible: Boolean(eligibilities.find(e => e.questionNo === q.questionNo)?.eligible) }) }));
    const currentRound = rounds.find(q => q.status === 'open') ?? rounds.filter(q => q.status === 'closed').at(-1);
    const units=unitRows.map(({questionNosJson,...u})=>({...u,questionNos:JSON.parse(questionNosJson) as string[],...(!teacher?{eligible:Boolean(eligibilities.find(e=>e.questionNo===(JSON.parse(questionNosJson) as string[])[0])?.eligible)}:{})}));
    const common = { ...(active.profile==='extended'?{profile:active.profile,units,currentUnit:units.find(u=>u.status==='open'),deadlineAt:active.deadlineAt,...(teacher?{durationSeconds:active.durationSeconds}:{}),resultRevision:active.resultRevision}:{}),...(teacher?{submissionVersions}:{}),phase: active.phase, mode: active.mode, questions: questions.map(q => q.questionNo), ...(active.phase === 'results' ? { results } : {}), ...(scoring ? { rounds, currentRound } : {}) };
    if(active.profile==='extended'){
      const owner=teacher?session.teacher_id:(await db.execute<[{owner:string}]>([{sql:'SELECT owner_teacher_id AS owner FROM activity WHERE id=?',params:[id],mode:'get'}]))[0].owner;
      const snapshot=await db.operation<import('./results-resolver.ts').ResultsSnapshot>('results-snapshot',{id,teacherId:owner});
      if(teacher||active.phase==='results'){
        Object.assign(common,{resolvedResults:snapshot.questions.map(q=>({questionNo:q.questionNo,state:q.state,originalFirst:q.originalFirst?.groupName??null,winner:q.winner?.groupName??null}))});
        if(active.phase==='results')Object.assign(common,{results:snapshot.questions.map(q=>({questionNo:q.questionNo,groupName:q.winner?.groupName??null,answerText:q.winner?.answerText??null})),resultRevision:snapshot.resultRevision});
      }
    }
    if (teacher)
        return { ...common, name: active.name, activityCode: active.activityCode, ...(scoring ? { scoreEntries: entries } : {}), groups: groups.map(g => ({ id: g.id, name: g.name, submissions: submissions.filter(s => s.groupId === g.id), ...(scoring ? { totalScore: scores.find(s => s.groupId === g.id)?.totalScore ?? 0, missStreak: g.missStreak } : {}) })) };
    return { ...common, groupName: groups[0]?.name, submissions: submissions.map(({ groupId, ...s }) => s), ...(scoring ? { totalScore: scores[0]?.totalScore ?? 0, scoreEntries: entries.map(({ groupId, ...e }) => e) } : {}) };
}
