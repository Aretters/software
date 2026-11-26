import {creationPolicyOrigin} from './create-policy.ts'
import {publishedScoreRows} from './published-score-rows.ts'
import type Database from 'better-sqlite3'
import { classroomRules,domainError } from './rules.ts'

export function freezePriority(db:Database.Database,id:string,unitId:string,time:number) {
  const rules=classroomRules(db,id)!
  const prior=db.prepare('SELECT source,priority_until FROM unit_priority_snapshot WHERE activity_id=? AND unit_id=?').get(id,unitId) as {source:string;priority_until:number}|undefined
  if(prior)return prior.source==='none'?prior.priority_until-3000:prior.priority_until
  const published=rules.rules_edition===2 && creationPolicyOrigin(db,id)==='fixed-v2-published'
  // 007: the sequential lowest-score priority can be switched off; a previous source with no paired group gives no priority.
  const paired=rules.priority_policy==='previous-final'&&Boolean(db.prepare('SELECT 1 FROM previous_group_mapping WHERE activity_id=?').get(id))
  const source=rules.opening_mode==='sequential'?(rules.priority_enabled===0?'none':'current'):paired?'previous':'none'
  const rows=source==='current'&&published?publishedScoreRows(db,id).map(g=>({groupId:g.groupId,total:g.wagerScore+g.speedScore})):source==='current'?db.prepare(`SELECT g.id AS groupId,COALESCE(SUM(s.wager_score+s.speed_score),0) AS total FROM activity_group g LEFT JOIN score_component_state s ON s.activity_id=g.activity_id AND s.group_id=g.id WHERE g.activity_id=? GROUP BY g.id`).all(id) as {groupId:string;total:number}[]:source==='previous'?db.prepare('SELECT group_id AS groupId,final_total AS total FROM previous_group_mapping WHERE activity_id=?').all(id) as {groupId:string;total:number}[]:[]
  const lowest=rows.length?Math.min(...rows.map(g=>g.total)):null
  const version=source==='current'&&published?(db.prepare('SELECT public_version AS v FROM activity_rules WHERE activity_id=?').get(id) as {v:number}).v:source==='previous'?(db.prepare('SELECT source_result_revision AS v FROM previous_group_mapping WHERE activity_id=? LIMIT 1').get(id) as {v:number}|undefined)?.v: (db.prepare('SELECT result_revision AS v FROM activity WHERE id=?').get(id) as {v:number}).v
  if(source==='previous'&&version===undefined)return domainError('INVALID_PRIORITY')
  db.prepare('INSERT INTO unit_priority_snapshot VALUES (?,?,?,?,?,?,?)').run(id,unitId,source,version??0,lowest,time,time+3000)
  for(const group of rows.filter(g=>g.total===lowest))db.prepare('INSERT INTO unit_priority_group VALUES (?,?,?)').run(id,unitId,group.groupId)
  return source==='none'?time:time+3000
}
