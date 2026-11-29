import {courseSummaryLoad} from './course-summary.ts'
import {registerCourseRoutes} from '../../apps/server/src/http/course-routes.ts'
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
import {DisplayWorker} from '../../apps/server/src/sheets/display-worker.ts'
import {SheetsRequestError,type GoogleSheets} from '../../apps/server/src/sheets/client.ts'
import {registerIdentityRoutes} from '../../apps/server/src/http/identity-routes.ts'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route.ts'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth.ts'

type ResponseSample={status:number;ms:number;body:Record<string,any>}
export async function enhancementsLoad(profile:'classroom'|'overload',opening:'sequential'|'all',edition:1|2=1,origin:'new'|'historical'='historical'){
  const previousKey=process.env.OPERATION_INTENT_KEY
  process.env.OPERATION_INTENT_KEY??=randomBytes(32).toString('hex')
  const teacherPort=Number(process.env.LOAD_TEACHER_PORT??4193)
  if(!Number.isInteger(teacherPort)||teacherPort<1024||teacherPort>65534)throw Error('LOAD_TEACHER_PORT必須1024至65534')
  const studentPort=teacherPort+1,db=new ClassroomDatabase(':memory:'),queue=new ReceiveQueue()
  // 012: fake Google worksheet for the preparing activity's preview/import; any write attempt is counted and refused.
  const importSheet={reads:0,writes:0,grid:{sheetId:7,merges:[],cells:{B4:'題號',C4:'題目內容',D4:'作答',...Object.fromEntries([5,7,9,11,13,15].flatMap((r,i)=>[['B'+r,i+1],['C'+r,'第 '+(i+1)+' 題題文'],['D'+r,'']]))}}}
  const fakeGoogle={read:async()=>{importSheet.reads++;await delay(20);return structuredClone(importSheet.grid)},titles:async()=>['學習單'],write:async()=>{importSheet.writes++;throw Error('no writes expected')},clear:async()=>{importSheet.writes++;throw Error('no writes expected')}} as unknown as GoogleSheets
  const entries=createEntries({teacherPort,studentPort,studentHost:'127.0.0.1'},apps=>{
    registerCourseRoutes(apps,db,queue);registerPrepareRoutes(apps,db,{username:'',passwordHash:''},queue);registerLiveRoutes(apps,db,queue);registerViewRoutes(apps,db);registerUnitRoutes(apps,db,queue);registerScoringRoutes(apps.teacher,db,queue);registerIdentityRoutes(apps,db,{});registerEndRoute(apps.teacher,db,queue);registerBonusRoutes(apps,db);registerImportRoutes(apps.teacher,db,new DesktopSheetsOAuth(),fakeGoogle,'unused.json')
  })
  const deadlines=new DeadlineScheduler(db,queue),teacher=createToken(),hash=await hashPassword('fixture-load-password')
  const request=async(id:string,user:string|null,path:string,payload?:object,method?:'PUT'):Promise<ResponseSample>=>{
    const role=user===null?'teacher':'student',port=user===null?teacherPort:studentPort,started=performance.now()
    const response=await fetch(`http://127.0.0.1:${port}/${role}/${path.startsWith('activities/join')?path:`activities/${id}/${path}`}`,{method:method??(payload?'POST':'GET'),headers:{origin:`http://127.0.0.1:${port}`,cookie:`buzzer_${role}=${user??teacher.token}`,...(payload?{'content-type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(5000)})
    return {status:response.status,ms:performance.now()-started,body:await response.json() as Record<string,any>}
  }
  // Starting an edition-2 sequential activity (and closing a unit) may already have opened the unit: open only when still pending, with its current revision.
  const openUnit=async(id:string,unit:string)=>{
    const [u]=await db.execute<[{status:string;revision:number}]>([{sql:'SELECT status,revision FROM question_unit WHERE activity_id=? AND id=?',params:[id,unit],mode:'get'}])
    if(u.status==='open')return
    const opened=await request(id,null,'units/open',{unitId:unit,expectedRevision:u.revision,requestId:randomUUID()});assert.equal(opened.status,200,JSON.stringify(opened.body))
  }
  const summaries:Awaited<ReturnType<typeof courseSummaryLoad>>[]=[]
  // 012 T019: while another activity is answered, a preparing edition-2 activity keeps previewing and importing the worksheet.
  const importers:{stop:()=>Promise<unknown>}[]=[]
  const importer=()=>{
    if(edition!==2||origin!=='new')return undefined
    let running=true,summary:Promise<object>|undefined
    const statuses:Record<string,number>={},times:number[]=[],counts={previews:0,imports:0}
    const note=(r:ResponseSample)=>{statuses[r.status]=(statuses[r.status]??0)+1;times.push(r.ms)}
    const failed=():ResponseSample=>({status:0,ms:5000,body:{}})
    const loop=(async()=>{
      const created=await db.operation<{activityId:string}>('classroom-create',{actor:{teacher_id:'load-teacher',token_hash:teacher.hash},body:{name:'012 import load',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2,durationSeconds:3600}})
      const body={spreadsheetId:'load-sheet',sheetName:'學習單',mode:'question-text'};let replace=false
      while(running){
        const preview=await request(created.activityId,null,'import',{...body,preview:true}).catch(failed);note(preview);counts.previews++
        if(preview.status===200){const saved=await request(created.activityId,null,'import',{...body,expectedCount:6,previewToken:preview.body.previewToken,...(replace?{replace:true}:{})}).catch(failed);note(saved);counts.imports++;if(saved.status===200)replace=true}
        await delay(25)
      }
      return created.activityId
    })()
    const handle={stop:()=>summary??=(async()=>{
      running=false;const id=await loop
      for(const code of Object.keys(statuses))assert.ok(['200','429','503'].includes(code),'import/preview must succeed or be explicitly refused: '+code)
      assert.ok((statuses[200]??0)>=2,'preview and import must make progress')
      const [saved]=await db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM question WHERE activity_id=?',params:[id],mode:'get'}])
      assert.equal(saved.n,6);assert.equal(importSheet.writes,0)
      const p95=times.sort((a,b)=>a-b)[Math.floor(times.length*0.95)]
      return {...counts,statuses,p95Ms:Math.ceil(p95),sheetReads:importSheet.reads,sheetWrites:importSheet.writes,savedQuestions:saved.n}
    })()}
    importers.push(handle);return handle
  }
  const create=async(users:number,endAt54=false,display=false)=>{
    let id=randomUUID();const code=String(Math.floor(Math.random()*1_000_000)).padStart(6,'0'),students=Array.from({length:users},createToken)
    if(origin==='new'){
      const created=await db.operation<{activityId:string}>('classroom-create',{actor:{teacher_id:'load-teacher',token_hash:teacher.hash},body:{name:'007 load',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2,durationSeconds:endAt54?(edition===2&&opening==='sequential'?30:54):3600}})
      id=created.activityId
      await db.execute([{sql:'UPDATE activity_rules SET opening_mode=?,priority_policy=?,public_scores_enabled=1 WHERE activity_id=?',params:[opening,opening==='all'?'none':'lowest-current',id]}])
    }else await db.execute([{sql:"INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile,duration_seconds) VALUES (?,?,?,'load-teacher','scoring-priority','extended',?)",params:[id,code,'historical load',endAt54?(edition===2&&opening==='sequential'?30:54):3600]},{sql:'INSERT INTO activity_rules(activity_id,rules_edition,opening_mode,priority_policy,public_scores_enabled) VALUES (?,?,?,?,1)',params:[id,edition,opening,opening==='all'?'none':'lowest-current']}],true)
    for(let group=0;group<10;group++)await db.execute([{sql:'INSERT INTO activity_group VALUES (?,?,?,?)',params:[id,'g'+group,'group'+group,'group'+group]},{sql:'INSERT INTO group_credential VALUES (?,?,?,1,1,1,NULL)',params:[id,'g'+group,hash]}],true)
    for(const [index,student] of students.entries())await db.execute([{sql:"INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)",params:[student.hash,student.expires,id,'g'+index%10]},{sql:'INSERT INTO student_session_guard VALUES (?,1,?)',params:[student.hash,randomUUID()]}],true)
    for(let unit=1;unit<=(edition===2&&!(endAt54&&opening==='sequential')?10:2);unit++)for(let child=1;child<=2;child++){
      const value=await request(id,null,'questions',{questionNo:`${unit}（${child}）`,unitId:String(unit),ordinal:(unit-1)*2+child-1,content:'Load question',kind:child===1?'single-choice':'short',...(child===1?{options:[{optionId:'a',text:'A'},{optionId:'b',text:'B'}],correctOptionId:'a'}:{}),requestId:randomUUID(),expectedRevision:(unit-1)*2+child-1})
      assert.equal(value.status,201)
    }
    if(display){
      // Slow, failing external sheet: the display outbox must keep retrying without blocking receipts.
      await db.execute([{sql:"UPDATE activity SET spreadsheet_id='load-sheet',sheet_id=0,sheet_title='load',import_fingerprint='load' WHERE id=?",params:[id]},
        {sql:"UPDATE activity_rules SET live_sheet_enabled=1 WHERE activity_id=?",params:[id]},
        {sql:"UPDATE question SET sheet_id=0,target_row=4+(SELECT ordinal FROM question_definition d WHERE d.activity_id=question.activity_id AND d.question_no=question.question_no),target_col=6 WHERE activity_id=?",params:[id]},
        {sql:"INSERT INTO sheet_destination_reservation VALUES ('load-sheet',0,?,1,1,NULL)",params:[id]}],true)
    }
    const courseSummary=edition===2?await courseSummaryLoad(db,id,users,studentPort):undefined
    if(courseSummary)summaries.push(courseSummary)
    assert.equal((await request(id,null,'start',{})).status,200)
    if(opening==='sequential')await openUnit(id,'1')
    return {id,code,students:students.map(s=>s.token),courseSummary}
  }
  const send=(id:string,user:string,unit:string,requestId=randomUUID())=>request(id,user,'batches',{unitId:unit,requestId,answers:[{questionNo:`${unit}（1）`,optionId:'a',wager:1},{questionNo:`${unit}（2）`,answerText:'load answer',wager:edition===2?1:0}]})
  const verify=async(id:string)=>{
    const [answers,states,ledger]=await db.execute<[{groupId:string;receiptSeq:number;wager:number;status:string;questionNo:string}[],{groupId:string;questionNo:string;wagerScore:number;speedScore:number}[],{total:number}]>([{sql:'SELECT s.group_id AS groupId,s.receipt_seq AS receiptSeq,s.wager,j.status,s.question_no AS questionNo FROM submission s JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? ORDER BY receipt_seq',params:[id],mode:'all'},{sql:'SELECT group_id AS groupId,question_no AS questionNo,wager_score AS wagerScore,speed_score AS speedScore FROM score_component_state WHERE activity_id=?',params:[id],mode:'all'},{sql:'SELECT COALESCE(SUM(delta),0) AS total FROM score_component_entry WHERE activity_id=?',params:[id],mode:'get'}])
    assert.deepEqual(answers.map(a=>a.receiptSeq),answers.map((_,i)=>i+1))
    if(edition===1){
      for(const q of new Set(answers.map(a=>a.questionNo)))for(const expected of calculateScores(answers.filter(a=>a.questionNo===q))){const actual=states.find(s=>s.groupId===expected.groupId&&s.questionNo===q)!;assert.equal(actual.wagerScore,expected.wagerScore);assert.equal(actual.speedScore,expected.speedScore)}
    }else for(const unit of new Set(answers.map(a=>a.questionNo.split('（')[0]))){
      const first=answers.filter(a=>a.questionNo===`${unit}（1）`)
      const units=first.map(a=>{const children=answers.filter(b=>b.groupId===a.groupId&&b.questionNo.startsWith(unit+'（'));assert.equal(children.length,2);assert.ok(children.every(b=>b.wager===a.wager));return {...a,status:children.some(b=>b.status==='incorrect')?'incorrect':children.every(b=>b.status==='correct')?'correct':'pending'}})
      for(const expected of calculateScores(units)){const head=states.find(s=>s.groupId===expected.groupId&&s.questionNo===`${unit}（1）`)!;const tail=states.find(s=>s.groupId===expected.groupId&&s.questionNo===`${unit}（2）`)!;assert.equal(head.wagerScore,expected.wagerScore);assert.equal(head.speedScore,expected.speedScore);assert.equal(tail.wagerScore+tail.speedScore,0)}
    }
    assert.equal(ledger.total,states.reduce((sum,s)=>sum+s.wagerScore+s.speedScore,0))
    return answers.length
  }
  const closeAndGrade=async(id:string,unit:string)=>{
    assert.equal((await request(id,null,'units/close',{unitId:unit,expectedRevision:1,requestId:randomUUID()})).status,200)
    const progress=await request(id,null,'progress?questionNo='+encodeURIComponent(`${unit}（2）`))
    if(progress.body.answers.length)assert.equal((await request(id,null,'grading-batches',{questionNo:`${unit}（2）`,status:'correct',requestId:randomUUID(),targets:progress.body.answers.map((a:{groupId:string;judgmentRevision:number})=>({groupId:a.groupId,expectedJudgmentRevision:a.judgmentRevision}))})).status,200)
  }
  const slowSheet={read:async()=>{await delay(1000);throw new SheetsRequestError(503,'slow fake sheet')},write:async()=>{throw Error('no writes expected')},clear:async()=>{throw Error('no writes expected')}} as unknown as GoogleSheets
  const display=new DisplayWorker(db,()=>slowSheet,Date.now,100)
  const history=createToken()
  const historyRequest=async():Promise<ResponseSample>=>{const started=performance.now();const response=await fetch(`http://127.0.0.1:${studentPort}/student/history`,{headers:{cookie:`buzzer_history_student=${history.token}`},signal:AbortSignal.timeout(5000)});return {status:response.status,ms:performance.now()-started,body:await response.json() as Record<string,any>}}
  try{
    await db.execute([{sql:"INSERT INTO teacher VALUES ('load-teacher','load','load','load','local','fixture-not-a-credential','active',1)"},{sql:"INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,'load-teacher')",params:[teacher.hash,teacher.expires]}],true)
    await entries.listen();deadlines.start()
    const summary:object[]=[]
    if(profile==='classroom')for(let round=0;round<3;round++){
      const f=await create(40),imp=importer(),sent=performance.now(),samples=await Promise.all(f.students.map(user=>send(f.id,user,'1'))),p95=samples.map(s=>s.ms).sort((a,b)=>a-b)[37]
      assert.equal(samples.filter(s=>s.status===200).length,10);assert.equal(samples.filter(s=>s.status===409).length,30);assert.ok(p95<=2000)
      await closeAndGrade(f.id,'1');await verify(f.id)
      assert.equal((await request(f.id,null,'end',{})).status,200)
      const views=await Promise.all(f.students.map(user=>request(f.id,user,'view')));assert.ok(views.every(s=>s.body.phase==='results'))
      const courseSummary=await f.courseSummary?.stop(15000)
      await delay(Math.max(0,sent+15001-performance.now()))
      assert.ok(performance.now()-sent>=15000)
      const importPreview=await imp?.stop()
      summary.push({courseSummary,...(importPreview?{importPreview}:{}),round:round+1,users:40,accepted:10,duplicate:30,p95Ms:Math.ceil(p95),elapsedMs:Math.ceil(performance.now()-sent)})
    }
    else for(const scenario of ['recovery','end'] as const){
      const withDisplay=scenario==='recovery'&&edition===1
      const f=await create(80,scenario==='end',withDisplay),imp=importer(),started=performance.now(),samples:Promise<ResponseSample>[]=[]
      // Edition2 sequential has a per-unit timer: close unit1 at24s, so unit2 expires at54s.
      const switchAt=scenario==='end'&&edition===2&&opening==='sequential'?3840:4800
      if(withDisplay){
        await db.execute([{sql:"INSERT INTO google_identity(id,sub,created_at) VALUES ('load-identity','load-sub',1) ON CONFLICT DO NOTHING"},{sql:'INSERT INTO identity_membership VALUES (?,?,?,?,1,1,NULL)',params:[randomUUID(),'load-identity',f.id,'g0']},{sql:"INSERT INTO history_session VALUES (?,'load-identity','student',?,NULL)",params:[history.hash,history.expires]}],true)
        display.start()
      }
      for(let i=0;i<9600;i++){
        const due=started+i*6.25;if(due>performance.now())await delay(due-performance.now())
        if(i===switchAt&&opening==='sequential'){await closeAndGrade(f.id,'1');await openUnit(f.id,'2')}
        samples.push(send(f.id,f.students[i%80],opening==='all'?String(1+Math.floor(i/80)%2):i>=switchAt?'2':'1').catch(()=>({status:0,ms:5000,body:{}})))
        if(i%160===0){if(withDisplay)samples.push(historyRequest().catch(()=>({status:0,ms:5000,body:{}})));samples.push(request(f.id,f.students[0],'leaderboard').catch(()=>({status:0,ms:5000,body:{}})));samples.push(request(f.id,null,'progress?questionNo='+encodeURIComponent('1（1）')).catch(()=>({status:0,ms:5000,body:{}})))}
        if(i%2400===0)console.log(JSON.stringify({progress:scenario,seconds:Math.round((performance.now()-started)/1000),opening}))
      }
      await delay(Math.max(0,started+60000-performance.now()))
      const results=await Promise.all(samples),statuses:Record<string,number>={}
      for(const result of results){statuses[result.status]=(statuses[result.status]??0)+1;assert.ok([200,400,409,429,503].includes(result.status),'connection failure or unexpected HTTP status')}
      const recoveryStarted=performance.now(),probe=await request(f.id,null,'view');assert.equal(probe.status,200);assert.ok(performance.now()-recoveryStarted<=5000)
      const recoveredMs=Math.ceil(performance.now()-recoveryStarted)
      if(edition===2)for(let second=1;second<=5;second++){await delay(Math.max(0,recoveryStarted+second*1000-performance.now()));assert.equal((await request(f.id,null,'view')).status,200)}
      if(scenario==='end'){assert.equal(probe.body.phase,'results');assert.equal((await request(f.id,null,'end',{})).status,409)}else assert.equal((await request(f.id,null,'end',{})).status,200)
      const acceptedRows=await verify(f.id);assert.equal(acceptedRows,40)
      let displayState:unknown
      if(withDisplay){
        await display.stop()
        const [box,ops]=await db.execute<[{state:string;desired:number;processed:number},{failed:number;unknown:number;success:number}]>([{sql:'SELECT state,desired_generation AS desired,processed_generation AS processed FROM display_outbox WHERE activity_id=?',params:[f.id],mode:'get'},{sql:"SELECT SUM(status='failed') AS failed,SUM(status='unknown') AS unknown,SUM(status='success') AS success FROM verified_export WHERE activity_id=? AND purpose='display'",params:[f.id],mode:'get'}])
        assert.notEqual(box.state,'running');assert.equal(ops.unknown,0);assert.ok(ops.failed>0)
        displayState={outbox:box.state,desiredGeneration:box.desired,processedGeneration:box.processed,failedAttempts:ops.failed,unknown:ops.unknown}
      }
      const courseSummary=await f.courseSummary?.stop()
      const importPreview=await imp?.stop()
      summary.push({courseSummary,...(importPreview?{importPreview}:{}),scenario,users:80,targetRate:160,durationSeconds:60,requests:results.length,statuses,acceptedRows,recoveryMs:recoveredMs,...(displayState?{slowSheetDisplay:displayState,historyPolling:true}:{})})
    }
    return {mode:'classroom-v1',rulesEdition:edition,creationOrigin:origin,opening,profile,summary,scope:edition===2?'mixed submissions and authorized course summaries; seed009 100 activities, original160rps plus16 summary GET/s, five recovery probes; no real Google':'mixed-choice/short submissions, priority, auto-close, batch, public, progress; overload recovery also runs a slow failing fake Sheet through the display worker and history polling (no real Google)'}
  }finally{await Promise.allSettled(summaries.map(s=>s.stop()));await Promise.allSettled(importers.map(i=>i.stop()));await display.stop();await deadlines.stop();await entries.close();await db.close();if(previousKey===undefined)delete process.env.OPERATION_INTENT_KEY;else process.env.OPERATION_INTENT_KEY=previousKey}
}
