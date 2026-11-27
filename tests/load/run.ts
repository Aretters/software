import {readUITrace} from './ui-trace.ts';
import {registerUnitRoutes} from '../../apps/server/src/http/unit-routes.ts';
import {registerBonusRoutes} from '../../apps/server/src/http/bonus-routes.ts';
import {DeadlineScheduler} from '../../apps/server/src/activity/deadline-scheduler.ts';
import {registerRoundRoutes} from '../../apps/server/src/http/round-routes.ts'
import {registerScoringRoutes} from '../../apps/server/src/http/scoring-routes.ts'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes.ts'
import {authOverload} from './auth-overload.ts'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tokenHash } from '../../apps/server/src/auth/session.ts'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo.ts'
import { ClassroomDatabase } from '../../apps/server/src/db/writer.ts'
import { createEntries } from '../../apps/server/src/http/bootstrap.ts'
import { registerLiveRoutes } from '../../apps/server/src/http/live-routes.ts'
import { registerEndRoute } from '../../apps/server/src/http/end-route.ts'
import { registerViewRoutes } from '../../apps/server/src/http/view-routes.ts'
import { classroom } from './classroom.ts'
import { overload } from './overload.ts'

type Round = { id: string; teacher: string; students: string[] }
export type Environment = {
  setDuration:(round:Round,seconds:number)=>Promise<void>
  extended:boolean
  scoring:boolean
  preparePriority:(round:Round)=>Promise<void>
  verifyScores:(round:Round)=>Promise<void>
  createRound: (users: number, groupCount: number, questions: number) => Promise<Round>
  request: (
    round: Round, user: number, route: string, payload?: object,
  ) => Promise<{ status: number; body: Record<string, any>; ms: number }>
  submissions: (round: Round) => Promise<{ receipt_seq: number }[]>
}

const profile = process.argv.find((arg) => arg.startsWith('--profile='))?.split('=')[1] ?? 'classroom'
if (!['classroom','overload','auth'].includes(profile)) throw new Error('請選擇 classroom、overload 或 auth')

const mode=process.argv.find(arg=>arg.startsWith('--mode='))?.slice(7)??'legacy'
if(!['legacy','scoring-priority','extended','classroom-v1'].includes(mode))throw new Error('請選擇 legacy、scoring-priority、extended 或 classroom-v1，未知mode不接受')
const options=process.argv.slice(2)
if(options.some(a=>!/^--(?:profile|mode|opening|rules-edition|creation-origin|ui-trace)=.+$/.test(a))||new Set(options.map(a=>a.split('=')[0])).size!==options.length)throw Error('未知或重複的負載參數')
const tracePath=options.find(a=>a.startsWith('--ui-trace='))?.slice(11)
if(tracePath&&mode!=='classroom-v1')throw Error('010證據僅適用classroom-v1')
const uiEvidence=tracePath?await readUITrace(tracePath):undefined
if(mode==='classroom-v1'){
 const opening=process.argv.find(a=>a.startsWith('--opening='))?.slice(10)??'sequential'
 if(!['sequential','all'].includes(opening)||profile==='auth')throw Error('classroom-v1請選sequential/all與classroom/overload')
 const edition=process.argv.find(a=>a.startsWith('--rules-edition='))?.split('=')[1]??'1'
 const origin=process.argv.find(a=>a.startsWith('--creation-origin='))?.split('=')[1]??(edition==='2'?'new':'historical')
 if(!['1','2'].includes(edition)||!['new','historical'].includes(origin)||edition==='1'&&origin==='new')throw Error('版次只能1/2；新來源僅限2')
 // [009-ROW4] Edition2 mixed scenarios also exercise authorized course summaries.
 const {enhancementsLoad}=await import('./enhancements-mixed.ts')
 const outcome=await enhancementsLoad(profile as 'classroom'|'overload',opening as 'sequential'|'all',Number(edition) as 1|2,origin as 'new'|'historical')
 console.log(JSON.stringify(uiEvidence?{uiEvidence,profile,outcome}:outcome,null,2))
 process.exit(0)
}
if(options.some(a=>/^--(?:opening|rules-edition|creation-origin)=/.test(a)))throw Error('opening僅供classroom-v1使用')
const folder = await mkdtemp(join(tmpdir(), 'buzzer-load-'))
const db = new ClassroomDatabase(join(folder, 'load.sqlite'))
const queue = new ReceiveQueue()
const deadlines=new DeadlineScheduler(db,queue)
const teacherPort = Number(process.env.LOAD_TEACHER_PORT??4193)
if(!Number.isInteger(teacherPort)||teacherPort<1024||teacherPort>65534)throw Error('LOAD_TEACHER_PORT必須1024至65534')
const studentPort = teacherPort+1
const entries = createEntries({ teacherPort, studentPort, studentHost: '127.0.0.1' }, (apps) => {
  registerUnitRoutes(apps,db,queue)
  registerBonusRoutes(apps,db)
  registerPrepareRoutes(apps,db,{username:'',passwordHash:''})
  registerLiveRoutes(apps, db, queue)
  registerRoundRoutes(apps.teacher,db,queue)
  registerScoringRoutes(apps.teacher,db,queue)
  registerEndRoute(apps.teacher, db, queue)
  registerViewRoutes(apps, db)
})
let activityCode = 0
const result = {
  async setDuration(round,seconds){await db.execute([{sql:'UPDATE activity SET duration_seconds=? WHERE id=?',params:[seconds,round.id]}])},
  extended:mode==='extended',
  scoring:mode!=='legacy',
  async preparePriority(round){await db.execute([{sql:"UPDATE priority_state SET miss_streak=3 WHERE activity_id=? AND group_id IN ('group-0','group-1')",params:[round.id]}])},
  async verifyScores(round){
    const [rows]=await db.execute<[{total:number;expected:number}[]]>([{sql:`SELECT g.total_score AS total,COALESCE((SELECT SUM(CASE j.status WHEN 'correct' THEN s.wager WHEN 'incorrect' THEN -s.wager ELSE 0 END) FROM judgment j JOIN submission s USING(activity_id,group_id,question_no) WHERE j.activity_id=g.activity_id AND j.group_id=g.group_id),0) AS expected FROM group_score g WHERE g.activity_id=?`,params:[round.id],mode:'all'}]);
    for(const row of rows)assert.equal(row.total,row.expected)
  },
  async createRound(users, groupCount, count) {
    const id = randomUUID()
    const teacher = randomBytes(32).toString('hex')
    const students = Array.from({ length: users }, () => randomBytes(32).toString('hex'))
    const groups = Array.from({ length: groupCount }, (_, index) => 'group-' + index)
    const expires = Date.now() + 600_000
    await db.execute([
      {sql:`INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES (?,?,?,?,'environment',?)`,params:[id,'負載老師',id,id,Date.now()]},
      { sql: 'INSERT INTO activity(id,activity_code,owner_teacher_id,mode,bonus_profile) VALUES (?,?,?,?,?)', params: [id, String(++activityCode).padStart(6, '0'),id,mode==='extended'?'scoring-priority':mode,mode==='extended'?'extended':'base'] },
      ...groups.map((group) => ({ sql: 'INSERT INTO activity_group VALUES (?,?,?,?)', params: [id, group, group, group] })),
      ...Array.from({ length: count }, (_, index) => mode==='extended'?[1,2].map(sub=>({sql:'INSERT INTO question VALUES (?,?,?,?,1,?,0,NULL)',params:[id,`${index+1}（${sub}）`,String(index+1),String(sub),index*2+sub]})):[{sql: 'INSERT INTO question VALUES (?,?,?,NULL,1,?,0,NULL)', params: [id, String(index + 1), String(index + 1), index]}]).flat(),
      { sql: "INSERT INTO session VALUES (?,'teacher',?,NULL,NULL,?)", params: [tokenHash(teacher), expires,id] },
      ...students.map((token, i) => ({
        sql: "INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)",
        params: [tokenHash(token), expires, id, groups[i % groupCount]],
      })),
    ], true)
    return { id, teacher, students }
  },
  async request(round, user, route, payload) {
    const role = user < 0 ? 'teacher' : 'student'
    const originalRoute=route;
    if(mode==='extended'&&payload){
      const body=payload as Record<string,unknown>;
      if(role==='teacher'&&route.startsWith('rounds/')){route=route.replace('rounds/','units/');payload={unitId:body.questionNo,expectedRevision:body.expectedRevision,requestId:body.requestId}}
      else if(role==='student'&&route==='submissions'){route='batches';payload={unitId:body.questionNo,requestId:randomUUID(),answers:[1,2].map(sub=>({questionNo:`${body.questionNo}（${sub}）`,answerText:body.answerText,wager:body.wager??1}))}}
      else if(role==='teacher'&&route==='judgments'){
       if(!String(body.questionNo).includes('（')){const responses=[];for(const sub of [1,2])responses.push(await result.request(round,user,route,{...body,questionNo:`${body.questionNo}（${sub}）`,requestId:String(body.requestId).slice(0,-1)+sub}));return responses[0]}
      }
    }

    const port = user < 0 ? teacherPort : studentPort
    const token = user < 0 ? round.teacher : round.students[user]
    const base = `http://127.0.0.1:${port}`
    const started = performance.now()
    const response = await fetch(`${base}/${role}/activities/${round.id}/${route}`, {
      method: route==='judgments'?'PUT':payload ? 'POST' : 'GET',
      headers: { Cookie: `buzzer_${role}=${token}`, Origin: base, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(mode==='scoring-priority'&&role==='student'&&route==='submissions'?{wager:1,...payload}:payload) : undefined,
      signal: AbortSignal.timeout(10_000),
    })
    return { status: mode==='extended'&&originalRoute==='submissions'&&response.status===200?201:response.status, body: response.headers.get('content-type')?.includes('application/json')?await response.json():{csv:await response.text()}, ms: performance.now() - started }
  },
  async submissions(round) {
    const [rows] = await db.execute<[{ receipt_seq: number }[]]>([{
      sql: 'SELECT receipt_seq FROM submission WHERE activity_id = ? ORDER BY receipt_seq',
      params: [round.id], mode: 'all',
    }])
    return rows
  },
} satisfies Environment

try {
  await deadlines.sweep()
  await entries.listen()
  deadlines.start()
  let scenarios: unknown
  if(profile==='auth'){
    const bounded=await authOverload()
    const round=await result.createRound(40,10,1)
    assert.equal((await result.request(round,-1,'start',{})).status,200)
    const burst=Array.from({length:32},(_,i)=>entries.teacher.inject({method:'POST',url:'/teacher/register',remoteAddress:`127.0.1.${i+1}`,
      headers:{host:`127.0.0.1:${teacherPort}`,origin:`http://127.0.0.1:${teacherPort}`},payload:{displayName:'負載老師',username:`load_${i}`,password:'load-test-password',confirmPassword:'load-test-password'}}))
    const students=Array.from({length:40},(_,i)=>result.request(round,i,'submissions',{questionNo:'1',answerText:'負載測試'}))
    const [auth,answers]=await Promise.all([Promise.all(burst),Promise.all(students)])
    assert.equal(auth.filter(r=>r.statusCode===201).length,10)
    assert.equal(auth.filter(r=>r.statusCode===429).length,22)
    assert.equal(answers.filter(r=>r.status===201).length,10)
    assert.equal(answers.filter(r=>r.status===409).length,30)
    assert.equal((await result.submissions(round)).length,10)
    const recovered=await entries.teacher.inject({method:'POST',url:'/teacher/register',remoteAddress:'127.0.2.1',headers:{host:`127.0.0.1:${teacherPort}`,origin:`http://127.0.0.1:${teacherPort}`},payload:{displayName:'恢復老師',username:'recovered',password:'load-test-password',confirmPassword:'load-test-password'}})
    assert.equal(recovered.statusCode,201)
    scenarios={bounded,authCreated:10,authLimited:22,studentAccepted:10,studentDuplicate:30,recovered:true}
  }else scenarios=await (profile==='classroom'?classroom:overload)(result)
  console.log(JSON.stringify({ profile,mode, node: process.version, scenarios },null,2))
} finally {
  await deadlines.stop()
  await entries.close()
  await db.close()
  await rm(folder, { recursive: true, force: true })
}
