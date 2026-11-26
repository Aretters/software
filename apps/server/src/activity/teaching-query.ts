import type Database from 'better-sqlite3'
import type { Session } from '../auth/session.ts'
import { classroomRules, domainError, studentProof, teacherProof } from './rules.ts'
import { canonicalDigest } from '../http/teaching-routes.ts'
import { questionList } from '../teaching/questions.ts'
import { publishedScores } from './teaching-snapshot.ts'
import { displayStatus } from '../sheets/display-plan.ts'
import { chatList } from './chat.ts'

function page<T>(items:T[],query:Record<string,unknown>,scope:string) {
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

export function teachingQuery(db:Database.Database,kind:string,input:Record<string,unknown>) {
  return db.transaction(()=>{
    const id=String(input.id),rules=classroomRules(db,id),session=input.session as Session|undefined
    if(!rules)return domainError('NOT_FOUND')
    if(!session)return domainError('LOGIN_REQUIRED')
    const teacher=session.role==='teacher'
    if(teacher)teacherProof(db,id,session,true)
    else studentProof(db,id,session.group_id??'',session.token_hash)
    const query=(input.query??{}) as Record<string,unknown>
    const scope=canonicalDigest([kind,id,session.role,session.teacher_id??session.group_id])
    if(kind==='questions')return page(questionList(db,id,teacher),query,scope)
    if(kind==='leaderboard'){
      if(Object.keys(query).length)return domainError('INVALID_QUERY')
      // Edition 2 (OpenSpec parity): once the activity ends every participant sees the full published ranking.
      const ended=rules.rules_edition===2&&(db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}).phase==='results'
      if(!rules.public_scores_enabled&&!ended)return domainError('PUBLIC_SCORES_DISABLED')
      return publishedScores(db,id)
    }
    if(kind==='top-five'){
      // 007: rank, group name and published total only; no answers, wagers or progress.
      if(Object.keys(query).length)return domainError('INVALID_QUERY')
      const scores=publishedScores(db,id)
      return {publicVersion:scores.publicVersion,provisional:scores.provisional,rows:scores.rows.slice(0,5).map(r=>({rank:r.rank,groupName:r.groupName,totalScore:r.totalScore}))}
    }
    if(kind==='chat'){
      if(teacher||rules.rules_edition!==2)return domainError('NOT_FOUND')
      return chatList(db,id,query)
    }
    if(!teacher)return domainError('NOT_FOUND')
    if(kind==='rules'){
      if(Object.keys(query).length)return domainError('INVALID_QUERY')
      return {rulesVersion:rules.rules_version,openingMode:rules.opening_mode,priorityPolicy:rules.priority_policy,previousActivityId:rules.previous_activity_id,publicScoresEnabled:Boolean(rules.public_scores_enabled),liveSheetEnabled:Boolean(rules.live_sheet_enabled),rulesEdition:rules.rules_edition,priorityEnabled:Boolean(rules.priority_enabled),syncAfterClose:Boolean(rules.sync_after_close),previousAutoMatch:Boolean(rules.previous_auto_match),revision:rules.rules_revision,groupMappings:db.prepare('SELECT group_id AS groupId,source_group_id AS sourceGroupId,source_result_revision AS previousResultRevision FROM previous_group_mapping WHERE activity_id=? ORDER BY group_id').all(id)}
    }
    if(kind==='previous-score-sources'){
      const candidates=rules.rules_edition===2
        // Edition 2: ended activities of the same course (standalone: the teacher's standalone ones); pending answers allowed.
        ?db.prepare(`SELECT a.id AS activityId,a.name,a.result_revision AS resultRevision FROM activity a JOIN activity c ON c.id=? WHERE a.phase='results' AND a.id<>c.id AND a.course_id IS c.course_id AND (c.course_id IS NOT NULL OR a.owner_teacher_id=?) ORDER BY a.closed_at DESC,a.id`).all(id,session.teacher_id??'')
        :db.prepare(`SELECT id AS activityId,name,result_revision AS resultRevision FROM activity WHERE owner_teacher_id=? AND phase='results' AND id<>? AND NOT EXISTS(SELECT 1 FROM judgment WHERE activity_id=activity.id AND status='pending') ORDER BY closed_at DESC,id`).all(session.teacher_id??'',id)
      return page(candidates,query,scope)
    }
    if(kind==='progress'){
      if(Object.keys(query).some(k=>k!=='questionNo'))return domainError('INVALID_QUERY')
      const selected=query.questionNo??(db.prepare("SELECT question_no FROM question_round WHERE activity_id=? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'closed' THEN 1 ELSE 2 END,ordinal LIMIT 1").get(id) as {question_no:string}|undefined)?.question_no
      if(typeof selected!=='string'||!db.prepare('SELECT 1 FROM question WHERE activity_id=? AND question_no=?').get(id,selected))return domainError('INVALID_QUESTION')
      const total=db.prepare('SELECT COUNT(*) AS n FROM activity_group WHERE activity_id=?').get(id) as {n:number}
      const answers=db.prepare('SELECT s.group_id AS groupId,g.display_name AS groupName,s.answer_text AS answerText,s.wager,s.receipt_seq AS receiptSeq,s.received_at AS receivedAt,(SELECT a.display_name FROM submission_author a JOIN unit_membership m ON m.activity_id=a.activity_id AND m.unit_id=a.unit_id WHERE a.activity_id=s.activity_id AND a.group_id=s.group_id AND m.question_no=s.question_no) AS submittedBy,s.received_at-(SELECT r.opened_at FROM question_round r WHERE r.activity_id=s.activity_id AND r.question_no=s.question_no) AS elapsedMs,j.status,j.revision AS judgmentRevision FROM submission s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? AND s.question_no=? ORDER BY s.receipt_seq').all(id,selected)
      return {selectedQuestion:selected,groupCount:total.n,submittedGroupCount:answers.length,answers}
    }
    if(kind==='judgment-audit'){
      // 008: grading history — who judged, as owner or teaching assistant, and when.
      if(Object.keys(query).some(k=>k!=='questionNo'))return domainError('INVALID_QUERY')
      return {items:db.prepare(`SELECT j.question_no AS questionNo,g.display_name AS groupName,j.status,j.revision,t.display_name AS actor,j.actor_role AS actorRole,j.created_at AS createdAt FROM judgment_audit j
        JOIN activity_group g ON g.activity_id=j.activity_id AND g.id=j.group_id JOIN teacher t ON t.id=j.actor_teacher_id WHERE j.activity_id=? AND (? IS NULL OR j.question_no=?) ORDER BY j.created_at DESC LIMIT 200`).all(id,query.questionNo??null,query.questionNo??null)}
    }
    if(kind==='display-status'){
      if(Object.keys(query).length)return domainError('INVALID_QUERY')
      return displayStatus(db,id)
    }
    if(kind==='grading-batches'){
      const count=db.prepare('SELECT COUNT(*) AS n FROM grading_batch WHERE activity_id=?').get(id) as {n:number}
      if(Object.keys(query).some(k=>!['cursor','limit'].includes(k)))return domainError('INVALID_QUERY')
      const limit=query.limit===undefined?20:typeof query.limit==='string'&&/^\d+$/.test(query.limit)?Number(query.limit):NaN
      if(!Number.isSafeInteger(limit)||limit<1||limit>50)return domainError('INVALID_QUERY')
      let offset=0
      if(query.cursor!==undefined)try{if(typeof query.cursor!=='string'||query.cursor.length>1000)return domainError('INVALID_QUERY');const value=JSON.parse(Buffer.from(query.cursor,'base64url').toString());if(value.scope!==scope||!Number.isSafeInteger(value.offset)||value.offset<0||value.offset>count.n)return domainError('INVALID_QUERY');offset=value.offset}catch{return domainError('INVALID_QUERY')}
      const items=(db.prepare('SELECT batch_id AS batchId,question_no AS questionNo,status,created_at AS createdAt FROM grading_batch WHERE activity_id=? ORDER BY created_at DESC,batch_id DESC LIMIT ? OFFSET ?').all(id,limit,offset) as {batchId:string;questionNo:string;status:string;createdAt:number}[]).map(batch=>({...batch,batchRevision:batch.status==='undone'?1:0,undoable:batch.status==='applied'&&!db.prepare('SELECT 1 FROM grading_batch_item i JOIN judgment j USING(activity_id,group_id,question_no) WHERE i.batch_id=? AND i.after_revision<>j.revision LIMIT 1').get(batch.batchId)}))
      return {items,nextCursor:offset+limit<count.n?Buffer.from(JSON.stringify({scope,offset:offset+limit})).toString('base64url'):null}
    }
    return domainError('CLASSROOM_NOT_READY')
  })()
}
