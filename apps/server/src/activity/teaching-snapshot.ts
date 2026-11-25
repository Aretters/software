import type Database from 'better-sqlite3'
import { classroomRules, domainError } from './rules.ts'
import { teacherProof, studentProof } from './rules.ts'
import type { Session } from '../auth/session.ts'
import type { ActivitySnapshot } from './views.ts'
import { resultsSnapshot } from './results-resolver.ts'

export type PublishedScore = { groupName: string; wagerScore: number; speedScore: number; totalScore: number; rank: number }

/** Explicit allowlist; never spread a teacher snapshot into a student response. */
export function publishedScores(db: Database.Database, activityId: string): { publicVersion: number; provisional: boolean; rows: PublishedScore[] } {
  const rules = classroomRules(db, activityId)
  if (!rules) return domainError('NOT_FOUND')
  const rows = db.prepare(`SELECT g.id AS groupId,g.display_name AS groupName,
    COALESCE(SUM(CASE WHEN p.unit_id IS NOT NULL THEN s.wager_score ELSE 0 END),0) AS wagerScore,
    COALESCE(SUM(CASE WHEN p.unit_id IS NOT NULL THEN s.speed_score ELSE 0 END),0) AS speedScore,
    MAX(CASE WHEN p.unit_id IS NOT NULL AND s.provisional_reason IS NOT NULL THEN 1 ELSE 0 END) AS provisional
    FROM activity_group g LEFT JOIN score_component_state s ON s.activity_id=g.activity_id AND s.group_id=g.id
    LEFT JOIN unit_membership m ON m.activity_id=s.activity_id AND m.question_no=s.question_no
    LEFT JOIN published_unit_state p ON p.activity_id=m.activity_id AND p.unit_id=m.unit_id
    WHERE g.activity_id=? GROUP BY g.id ORDER BY (wagerScore+speedScore) DESC,g.display_name,g.id`).all(activityId) as { groupId: string; groupName: string; wagerScore: number; speedScore: number; provisional: number }[]
  let previous: number | undefined, rank = 0
  const publicRows = rows.map((row, index) => {
    const totalScore = row.wagerScore + row.speedScore
    if (previous !== totalScore) rank = index + 1
    previous = totalScore
    return { groupName: row.groupName, wagerScore: row.wagerScore, speedScore: row.speedScore, totalScore, rank }
  })
  return { publicVersion: rules.public_version, provisional: rows.some(row => row.provisional === 1), rows: publicRows }
}

export type DisplayStatus = {
  desiredGeneration: number
  processedGeneration: number
  state: 'waiting' | 'running' | 'blocked' | 'idle'
  items: { questionNo: string; desiredRevision: number; lastVerifiedRevision: number | null; syncState: string }[]
}

export function classroomView(db: Database.Database, id: string, session: Session): ActivitySnapshot | undefined {
  return db.transaction(() => {
    const rules = classroomRules(db,id)
    if (!rules) return undefined
    const teacher=session.role==='teacher'
    const proof = teacher ? teacherProof(db,id,session,true) : undefined
    if (!teacher) studentProof(db,id,session.group_id??'',session.token_hash)
    const activity=db.prepare('SELECT * FROM activity WHERE id=?').get(id) as {owner_teacher_id:string;name:string;activity_code:string;phase:string;revision:number;duration_seconds:number|null;deadline_at:number|null}
    const exporting=teacher?db.prepare("SELECT e.operation_id AS exportOperationId,e.status AS exportStatus FROM verified_export e JOIN activity a ON a.export_lock=e.operation_id WHERE a.id=?").get(id) as {exportOperationId:string;exportStatus:string}|undefined:undefined
    const snapshot=resultsSnapshot(db,id,activity.owner_teacher_id)!
    const scores=publishedScores(db,id)
    const units=(db.prepare('SELECT id,kind,ordinal,status,revision,opened_at AS openedAt,priority_until AS priorityUntil,wager_enabled AS wagerEnabled,deadline_at AS deadlineAt FROM question_unit WHERE activity_id=? ORDER BY ordinal').all(id) as {id:string;kind:string;ordinal:number;status:string;revision:number;openedAt:number|null;priorityUntil:number|null;wagerEnabled:number|boolean;deadlineAt:number|null}[]).map(u=>({...u,wagerEnabled:Boolean(u.wagerEnabled)})).map(u=>({...u,questionNos:(db.prepare('SELECT question_no FROM unit_membership WHERE activity_id=? AND unit_id=? ORDER BY ordinal').all(id,u.id) as {question_no:string}[]).map(q=>q.question_no),...(!teacher?{eligible:Boolean(db.prepare('SELECT 1 FROM unit_priority_group WHERE activity_id=? AND unit_id=? AND group_id=?').get(id,u.id,session.group_id??''))}:{})}))
    const rounds=db.prepare('SELECT question_no AS questionNo,ordinal,status,revision,opened_at AS openedAt,priority_until AS priorityUntil,closed_at AS closedAt FROM question_round WHERE activity_id=? ORDER BY ordinal').all(id) as NonNullable<ActivitySnapshot['rounds']>
    const submissions=(groupId:string)=>snapshot.questions.flatMap(q=>q.submissions.filter(s=>s.groupId===groupId).map(s=>{
      const published=Boolean(db.prepare('SELECT 1 FROM published_unit_state p JOIN unit_membership m USING(activity_id,unit_id) WHERE m.activity_id=? AND m.question_no=?').get(id,q.questionNo))
      return {questionNo:q.questionNo,answerText:s.answerText,wager:s.wager,...(teacher?{receivedAt:s.receivedAt,receiptSeq:s.receiptSeq}:{}),...(teacher||published?{status:s.status,revision:s.judgmentRevision,delta:s.score,wagerScore:s.wagerScore,speedScore:s.speedScore,pendingSpeedReason:s.pendingSpeedReason}:{})}
    }))
    const common={rulesVersion:'classroom-v1',rulesEdition:rules.rules_edition,priorityEnabled:Boolean(rules.priority_enabled),syncAfterClose:Boolean(rules.sync_after_close),publicVersion:rules.public_version,phase:activity.phase,mode:'scoring-priority',profile:'extended',openingMode:rules.opening_mode,questions:snapshot.questions.map(q=>q.questionNo),units,currentUnit:units.find(u=>u.status==='open'),rounds,currentRound:rounds.find(q=>q.status==='open'),deadlineAt:activity.deadline_at,publicScoresEnabled:Boolean(rules.public_scores_enabled)}
    if(teacher)return {...common,viewerRole:proof?.assistant?'assistant':'owner',...(exporting??{}),name:activity.name,activityCode:activity.activity_code,activityRevision:activity.revision,durationSeconds:activity.duration_seconds,resultRevision:snapshot.resultRevision,resolvedResults:snapshot.questions.map(q=>({questionNo:q.questionNo,state:q.state,originalFirst:q.originalFirst?.groupName??null,winner:q.winner?.groupName??null})),results:activity.phase==='results'?snapshot.questions.map(q=>({questionNo:q.questionNo,groupName:q.winner?.groupName??null,answerText:q.winner?.answerText??null})):undefined,groups:snapshot.groups.map(g=>({...g,credentialRevision:(db.prepare('SELECT credential_revision AS revision FROM group_credential WHERE activity_id=? AND group_id=?').get(id,g.id) as {revision:number}|undefined)?.revision,submissions:submissions(g.id)}))}
    const own=snapshot.groups.find(g=>g.id===session.group_id)!
    const publishedOwn=db.prepare(`SELECT COALESCE(SUM(s.wager_score),0) AS wagerScore,COALESCE(SUM(s.speed_score),0) AS speedScore FROM score_component_state s JOIN unit_membership m USING(activity_id,question_no) JOIN published_unit_state p USING(activity_id,unit_id) WHERE s.activity_id=? AND s.group_id=?`).get(id,session.group_id??'') as {wagerScore:number;speedScore:number}
    return {...common,groupName:own.name,totalScore:publishedOwn.wagerScore+publishedOwn.speedScore,...publishedOwn,submissions:submissions(own.id)}
  })()
}
