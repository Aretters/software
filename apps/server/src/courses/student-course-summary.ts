import type Database from 'better-sqlite3'

export type ActivityScore={activityId:string;participated:boolean;publication:'not-participated'|'unpublished'|'published';wagerScore:number|null;speedScore:number|null;totalScore:number|null;provisional:boolean}
export type CourseSummary={membershipId:string;groupId:string;publishedTotalScore:number;provisional:boolean;activities:ActivityScore[]}

/** [009-ROW4] Caller must authorize current course membership inside the same transaction. */
export function studentCourseSummary(db:Database.Database,courseId:string,groupId:string,membershipId:string):CourseSummary{
 const rows=db.prepare(`SELECT a.id AS activityId,
 EXISTS(SELECT 1 FROM activity_group g WHERE g.activity_id=a.id AND g.id=?) AS participated,
 EXISTS(SELECT 1 FROM published_unit_state p WHERE p.activity_id=a.id) AS published,
 COALESCE(s.wager,0) AS wager,COALESCE(s.speed,0) AS speed,COALESCE(s.provisional,0) AS provisional
 FROM activity a LEFT JOIN (
 SELECT s.activity_id,SUM(s.wager_score) AS wager,SUM(s.speed_score) AS speed,
 MAX(CASE WHEN s.provisional_reason IS NOT NULL THEN 1 ELSE 0 END) AS provisional
 FROM activity ca JOIN score_component_state s ON s.activity_id=ca.id
 JOIN unit_membership m ON m.activity_id=s.activity_id AND m.question_no=s.question_no
 JOIN published_unit_state p ON p.activity_id=m.activity_id AND p.unit_id=m.unit_id
 WHERE ca.course_id=? AND s.group_id=? GROUP BY s.activity_id
 ) s ON s.activity_id=a.id WHERE a.course_id=? ORDER BY a.rowid DESC`).all(groupId,courseId,groupId,courseId) as {activityId:string;participated:number;published:number;wager:number;speed:number;provisional:number}[]
 const activities:ActivityScore[]=rows.map(r=>{
  const published=Boolean(r.participated&&r.published)
  return {activityId:r.activityId,participated:Boolean(r.participated),publication:!r.participated?'not-participated':published?'published':'unpublished',wagerScore:published?r.wager:null,speedScore:published?r.speed:null,totalScore:published?r.wager+r.speed:null,provisional:published&&Boolean(r.provisional)}
 })
 return {membershipId,groupId,publishedTotalScore:activities.reduce((sum,a)=>sum+(a.totalScore??0),0),provisional:activities.some(a=>a.provisional),activities}
}
