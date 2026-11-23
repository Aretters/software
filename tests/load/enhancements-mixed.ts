import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {ClassroomDatabase} from '../../apps/server/src/db/writer.ts'
import {ReceiveQueue} from '../../apps/server/src/admission/fifo.ts'
import {createEntries} from '../../apps/server/src/http/bootstrap.ts'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes.ts'
import {registerLiveRoutes} from '../../apps/server/src/http/live-routes.ts'
import {registerViewRoutes} from '../../apps/server/src/http/view-routes.ts'
import {registerUnitRoutes} from '../../apps/server/src/http/unit-routes.ts'
import {registerScoringRoutes} from '../../apps/server/src/http/scoring-routes.ts'
import {registerEndRoute} from '../../apps/server/src/http/end-route.ts'
import {registerBonusRoutes} from '../../apps/server/src/http/bonus-routes.ts'
import {DeadlineScheduler} from '../../apps/server/src/activity/deadline-scheduler.ts'
import {createToken} from '../../apps/server/src/auth/session.ts'
import {hashPassword} from '../../apps/server/src/auth/password.ts'
import {calculateScores} from '../../apps/server/src/activity/score-components.ts'

type ResponseSample={status:number;ms:number;body:Record<string,any>}
export async function enhancementsLoad(profile:'classroom'|'overload',opening:'sequential'|'all'){
  const previousKey=process.env.OPERATION_INTENT_KEY
  process.env.OPERATION_INTENT_KEY??=randomBytes(32).toString('hex')
  const db=new ClassroomDatabase(':memory:'),queue=new ReceiveQueue(),teacherPort=4193,studentPort=4194
  const entries=createEntries({teacherPort,studentPort,studentHost:'127.0.0.1'},apps=>{
    registerPrepareRoutes(apps,db,{username:'',passwordHash:''},queue);registerLiveRoutes(apps,db,queue);registerViewRoutes(apps,db);registerUnitRoutes(apps,db,queue);registerScoringRoutes(apps.teacher,db,queue);registerEndRoute(apps.teacher,db,queue);registerBonusRoutes(apps,db)
  })
  const deadlines=new DeadlineScheduler(db,queue),teacher=createToken(),hash=await hashPassword('fixture-load-password')
  const request=async(id:string,user:string|null,path:string,payload?:object,method?:'PUT'):Promise<ResponseSample>=>{
    const role=user===null?'teacher':'student',port=user===null?teacherPort:studentPort,started=performance.now()
    const response=await fetch(`http://127.0.0.1:${port}/${role}/${path.startsWith('activities/join')?path:`activities/${id}/${path}`}`,{method:method??(payload?'POST':'GET'),headers:{origin:`http://127.0.0.1:${port}`,cookie:`buzzer_${role}=${user??teacher.token}`,...(payload?{'content-type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(5000)})
    return {status:response.status,ms:performance.now()-started,body:await response.json() as Record<string,any>}
  }
  const create=async(users:number,endAt54=false)=>{
    const id=randomUUID(),code=String(Math.floor(Math.random()*1_000_000)).padStart(6,'0'),students=Array.from({length:users},createToken)
    await db.execute([{sql:"INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile,duration_seconds) VALUES (?,?,?,'load-teacher','scoring-priority','extended',?)",params:[id,code,'006 load',endAt54?54:3600]},{sql:'INSERT INTO activity_rules(activity_id,opening_mode,priority_policy,public_scores_enabled) VALUES (?,?,?,1)',params:[id,opening,opening==='all'?'none':'lowest-current']}],true)
    for(let group=0;group<10;group++)await db.execute([{sql:'INSERT INTO activity_group VALUES (?,?,?,?)',params:[id,'g'+group,'group'+group,'group'+group]},{sql:'INSERT INTO group_credential VALUES (?,?,?,1,1,1,NULL)',params:[id,'g'+group,hash]}],true)
    for(const [index,student] of students.entries())await db.execute([{sql:"INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)",params:[student.hash,student.expires,id,'g'+index%10]},{sql:'INSERT INTO student_session_guard VALUES (?,1,?)',params:[student.hash,randomUUID()]}],true)
    for(let unit=1;unit<=2;unit++)for(let child=1;child<=2;child++){
      const value=await request(id,null,'questions',{questionNo:`${unit}（${child}）`,unitId:String(unit),ordinal:(unit-1)*2+child-1,content:'Load question',kind:child===1?'single-choice':'short',...(child===1?{options:[{optionId:'a',text:'A'},{optionId:'b',text:'B'}],correctOptionId:'a'}:{}),requestId:randomUUID(),expectedRevision:(unit-1)*2+child-1})
      assert.equal(value.status,201)
    }
    assert.equal((await request(id,null,'start',{})).status,200)
    if(opening==='sequential')assert.equal((await request(id,null,'units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()})).status,200)
    return {id,code,students:students.map(s=>s.token)}
  }
  const send=(id:string,user:string,unit:string,requestId=randomUUID())=>request(id,user,'batches',{unitId:unit,requestId,answers:[{questionNo:`${unit}（1）`,optionId:'a',wager:1},{questionNo:`${unit}（2）`,answerText:'load answer',wager:0}]})
  const verify=async(id:string)=>{
    const [answers,states,ledger]=await db.execute<[{groupId:string;receiptSeq:number;wager:number;status:string;questionNo:string}[],{groupId:string;questionNo:string;wagerScore:number;speedScore:number}[],{total:number}]>([{sql:'SELECT s.group_id AS groupId,s.receipt_seq AS receiptSeq,s.wager,j.status,s.question_no AS questionNo FROM submission s JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? ORDER BY receipt_seq',params:[id],mode:'all'},{sql:'SELECT group_id AS groupId,question_no AS questionNo,wager_score AS wagerScore,speed_score AS speedScore FROM score_component_state WHERE activity_id=?',params:[id],mode:'all'},{sql:'SELECT COALESCE(SUM(delta),0) AS total FROM score_component_entry WHERE activity_id=?',params:[id],mode:'get'}])
    assert.deepEqual(answers.map(a=>a.receiptSeq),answers.map((_,i)=>i+1))
    for(const q of new Set(answers.map(a=>a.questionNo)))for(const expected of calculateScores(answers.filter(a=>a.questionNo===q))){const actual=states.find(s=>s.groupId===expected.groupId&&s.questionNo===q)!;assert.equal(actual.wagerScore,expected.wagerScore);assert.equal(actual.speedScore,expected.speedScore)}
    assert.equal(ledger.total,states.reduce((sum,s)=>sum+s.wagerScore+s.speedScore,0))
    return answers.length
  }
  const closeAndGrade=async(id:string,unit:string)=>{
    assert.equal((await request(id,null,'units/close',{unitId:unit,expectedRevision:1,requestId:randomUUID()})).status,200)
    const progress=await request(id,null,'progress?questionNo='+encodeURIComponent(`${unit}（2）`))
    if(progress.body.answers.length)assert.equal((await request(id,null,'grading-batches',{questionNo:`${unit}（2）`,status:'correct',requestId:randomUUID(),targets:progress.body.answers.map((a:{groupId:string;judgmentRevision:number})=>({groupId:a.groupId,expectedJudgmentRevision:a.judgmentRevision}))})).status,200)
  }
  try{
    await db.execute([{sql:"INSERT INTO teacher VALUES ('load-teacher','load','load','load','local','fixture-not-a-credential','active',1)"},{sql:"INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,'load-teacher')",params:[teacher.hash,teacher.expires]}],true)
    await entries.listen();deadlines.start()
    const summary:object[]=[]
    if(profile==='classroom')for(let round=0;round<3;round++){
      const f=await create(40),sent=performance.now(),samples=await Promise.all(f.students.map(user=>send(f.id,user,'1'))),p95=samples.map(s=>s.ms).sort((a,b)=>a-b)[37]
      assert.equal(samples.filter(s=>s.status===200).length,10);assert.equal(samples.filter(s=>s.status===409).length,30);assert.ok(p95<=2000)
      await closeAndGrade(f.id,'1');await verify(f.id)
      assert.equal((await request(f.id,null,'end',{})).status,200)
      const views=await Promise.all(f.students.map(user=>request(f.id,user,'view')));assert.ok(views.every(s=>s.body.phase==='results'))
      summary.push({round:round+1,users:40,accepted:10,duplicate:30,p95Ms:Math.ceil(p95),elapsedMs:Math.ceil(performance.now()-sent)})
    }
    else for(const scenario of ['recovery','end'] as const){
      const f=await create(80,scenario==='end'),started=performance.now(),samples:Promise<ResponseSample>[]=[]
      for(let i=0;i<9600;i++){
        const due=started+i*6.25;if(due>performance.now())await delay(due-performance.now())
        if(i===4800&&opening==='sequential'){await closeAndGrade(f.id,'1');assert.equal((await request(f.id,null,'units/open',{unitId:'2',expectedRevision:0,requestId:randomUUID()})).status,200)}
        samples.push(send(f.id,f.students[i%80],opening==='all'?String(1+Math.floor(i/80)%2):i>=4800?'2':'1').catch(()=>({status:0,ms:5000,body:{}})))
        if(i%160===0){samples.push(request(f.id,f.students[0],'leaderboard').catch(()=>({status:0,ms:5000,body:{}})));samples.push(request(f.id,null,'progress?questionNo='+encodeURIComponent('1（1）')).catch(()=>({status:0,ms:5000,body:{}})))}
        if(i%2400===0)console.log(JSON.stringify({progress:scenario,seconds:Math.round((performance.now()-started)/1000),opening}))
      }
      await delay(Math.max(0,started+60000-performance.now()))
      const results=await Promise.all(samples),statuses:Record<string,number>={}
      for(const result of results){statuses[result.status]=(statuses[result.status]??0)+1;assert.ok([200,400,409,429,503].includes(result.status),'connection failure or unexpected HTTP status')}
      const recoveryStarted=performance.now(),probe=await request(f.id,null,'view');assert.equal(probe.status,200);assert.ok(performance.now()-recoveryStarted<=5000)
      if(scenario==='end'){assert.equal(probe.body.phase,'results');assert.equal((await request(f.id,null,'end',{})).status,409)}else assert.equal((await request(f.id,null,'end',{})).status,200)
      const acceptedRows=await verify(f.id);assert.equal(acceptedRows,40)
      summary.push({scenario,users:80,targetRate:160,durationSeconds:60,requests:results.length,statuses,acceptedRows,recoveryMs:Math.ceil(performance.now()-recoveryStarted)})
    }
    return {mode:'classroom-v1',opening,profile,summary,scope:'core mixed-choice/short submissions, priority, auto-close, batch, public and progress; identity/Sheet failure mixing remains pending'}
  }finally{await deadlines.stop();await entries.close();await db.close();if(previousKey===undefined)delete process.env.OPERATION_INTENT_KEY;else process.env.OPERATION_INTENT_KEY=previousKey}
}
