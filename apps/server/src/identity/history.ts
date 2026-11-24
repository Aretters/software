import type Database from 'better-sqlite3'
import {domainError,classroomRules} from '../activity/rules.ts'
import {resultsSnapshot} from '../activity/results-resolver.ts'
import {canonicalDigest} from '../http/teaching-routes.ts'
import type {HistorySession} from './membership.ts'

/** Opaque cursor bound to identity, role and list; default 20, max 50, malformed or foreign cursors rejected. */
function page<T>(items:T[],query:Record<string,unknown>,scope:string){
 if(Object.keys(query).some(k=>!['cursor','limit'].includes(k)))return domainError('INVALID_QUERY')
 const limit=query.limit===undefined?20:typeof query.limit==='string'&&/^\d+$/.test(query.limit)?Number(query.limit):NaN
 if(!Number.isSafeInteger(limit)||limit<1||limit>50)return domainError('INVALID_QUERY')
 let offset=0
 if(query.cursor!==undefined){
  if(typeof query.cursor!=='string'||query.cursor.length>1000)return domainError('INVALID_QUERY')
  try{const value=JSON.parse(Buffer.from(query.cursor,'base64url').toString('utf8'));if(value.scope!==scope||!Number.isSafeInteger(value.offset)||value.offset<0||value.offset>items.length)return domainError('INVALID_QUERY');offset=value.offset}catch{return domainError('INVALID_QUERY')}
 }
 return {items:items.slice(offset,offset+limit),nextCursor:offset+limit<items.length?Buffer.from(JSON.stringify({scope,offset:offset+limit})).toString('base64url'):null}
}

export function teacherHistory(db:Database.Database,session:HistorySession,query:Record<string,unknown>){
 const items=db.prepare(`SELECT a.id AS activityId,a.name,a.phase,a.bonus_profile AS profile,(SELECT rules_version FROM activity_rules r WHERE r.activity_id=a.id) AS rulesVersion,a.closed_at AS closedAt,(SELECT COUNT(*) FROM activity_group g WHERE g.activity_id=a.id) AS groupCount
  FROM activity a WHERE a.owner_teacher_id=? ORDER BY COALESCE(a.closed_at,a.opened_at,0) DESC,a.id`).all(session.teacherId)
 return page(items,query,canonicalDigest(['teacher-history',session.identityId,session.teacherId]))
}

/** Owner-only summary; activities before 006 have no wager/speed split and say so instead of inventing 4/2/1. */
export function teacherHistoryDetail(db:Database.Database,session:HistorySession,activityId:string){
 if(!/^[\w-]{1,64}$/.test(activityId))return domainError('NOT_FOUND')
 const a=db.prepare('SELECT name,phase FROM activity WHERE id=? AND owner_teacher_id=?').get(activityId,session.teacherId) as {name:string;phase:string}|undefined
 if(!a)return domainError('NOT_FOUND')
 const snapshot=resultsSnapshot(db,activityId,session.teacherId!)!,classroom=Boolean(classroomRules(db,activityId))
 const groups=[...snapshot.groups].sort((x,y)=>y.totalScore-x.totalScore||(x.name<y.name?-1:x.name>y.name?1:0))
 let rank=0
 return {activityId,name:a.name,phase:a.phase,rulesVersion:classroom?'classroom-v1':null,scoreBreakdown:classroom?'provided':'not-provided',
  groups:groups.map((g,i)=>{if(i===0||g.totalScore!==groups[i-1].totalScore)rank=i+1;return {name:g.name,totalScore:g.totalScore,wagerScore:classroom?g.wagerScore??0:null,speedScore:classroom?g.speedScore??0:null,rank}}),
  questions:snapshot.questions.map(q=>({questionNo:q.questionNo,state:q.state,winner:q.winner?.groupName??null,answerText:q.winner?.answerText??null,referenceAnswer:q.referenceAnswer??null}))}
}

export function studentHistory(db:Database.Database,session:HistorySession,query:Record<string,unknown>){
 const items=db.prepare(`SELECT m.membership_id AS membershipId,m.activity_id AS activityId,a.name AS activityName,g.display_name AS groupName,a.phase,m.verified_at AS verifiedAt
  FROM identity_membership m JOIN activity a ON a.id=m.activity_id JOIN activity_group g ON g.activity_id=m.activity_id AND g.id=m.group_id
  WHERE m.identity_id=? AND m.revoked_at IS NULL ORDER BY m.verified_at DESC,m.membership_id`).all(session.identityId)
 return page(items,query,canonicalDigest(['student-history',session.identityId]))
}

/** Only the bound group's own rows, only published units' judgments/scores; open single-choice auto results never leak. */
export function studentHistoryDetail(db:Database.Database,session:HistorySession,activityId:string,membershipId:unknown){
 const memberships=db.prepare('SELECT membership_id AS id,group_id AS groupId FROM identity_membership WHERE identity_id=? AND activity_id=? AND revoked_at IS NULL ORDER BY verified_at').all(session.identityId,activityId) as {id:string;groupId:string}[]
 const chosen=membershipId===undefined?memberships.length===1?memberships[0]:undefined:memberships.find(m=>m.id===membershipId)
 if(!memberships.length||membershipId!==undefined&&!chosen)return domainError('NOT_FOUND')
 if(!chosen)return domainError('MEMBERSHIP_REQUIRED')
 const a=db.prepare('SELECT name,phase FROM activity WHERE id=?').get(activityId) as {name:string;phase:string}
 const group=db.prepare('SELECT display_name AS name FROM activity_group WHERE activity_id=? AND id=?').get(activityId,chosen.groupId) as {name:string}
 const rows=(db.prepare(`SELECT q.question_no AS questionNo,d.content,d.reference_answer AS referenceAnswer,s.answer_text AS answerText,s.wager,j.status,c.wager_score AS wagerScore,c.speed_score AS speedScore,c.provisional_reason AS pendingSpeedReason,
  EXISTS(SELECT 1 FROM unit_membership m JOIN published_unit_state p ON p.activity_id=m.activity_id AND p.unit_id=m.unit_id WHERE m.activity_id=q.activity_id AND m.question_no=q.question_no) AS published
  FROM question q LEFT JOIN question_definition d ON d.activity_id=q.activity_id AND d.question_no=q.question_no
  LEFT JOIN submission s ON s.activity_id=q.activity_id AND s.question_no=q.question_no AND s.group_id=?
  LEFT JOIN judgment j ON j.activity_id=s.activity_id AND j.question_no=s.question_no AND j.group_id=s.group_id
  LEFT JOIN score_component_state c ON c.activity_id=s.activity_id AND c.question_no=s.question_no AND c.group_id=s.group_id
  WHERE q.activity_id=? ORDER BY d.ordinal`).all(chosen.groupId,activityId) as {questionNo:string;content:string|null;referenceAnswer:string|null;answerText:string|null;wager:number|null;status:string|null;wagerScore:number|null;speedScore:number|null;pendingSpeedReason:string|null;published:number}[])
  .map(r=>({questionNo:r.questionNo,content:r.content,answerText:r.answerText,wager:r.wager,...(r.published?{status:r.answerText===null?'unanswered':r.status??'pending',wagerScore:r.wagerScore??0,speedScore:r.speedScore??0,pendingSpeedReason:r.pendingSpeedReason}:{status:'unpublished'}),...(a.phase==='results'?{referenceAnswer:r.referenceAnswer}:{})}))
 const published=rows.filter(r=>'wagerScore' in r) as {wagerScore:number;speedScore:number}[]
 const wagerScore=published.reduce((s,r)=>s+r.wagerScore,0),speedScore=published.reduce((s,r)=>s+r.speedScore,0)
 return {activityId,activityName:a.name,phase:a.phase,membershipId:chosen.id,groupName:group.name,wagerScore,speedScore,totalScore:wagerScore+speedScore,rows,otherMemberships:memberships.filter(m=>m.id!==chosen.id).map(m=>m.id)}
}
