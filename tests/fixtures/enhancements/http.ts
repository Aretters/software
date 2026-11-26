import {seedHistoricalActivity} from '../activity-history'
import {randomUUID} from 'node:crypto'
import {testApp} from '../teacher-onboarding/app'
import {registerLiveRoutes} from '../../../apps/server/src/http/live-routes'
import {registerViewRoutes} from '../../../apps/server/src/http/view-routes'
import {registerUnitRoutes} from '../../../apps/server/src/http/unit-routes'
import {registerScoringRoutes} from '../../../apps/server/src/http/scoring-routes'
import {registerEndRoute} from '../../../apps/server/src/http/end-route'
import {registerBonusRoutes} from '../../../apps/server/src/http/bonus-routes'
import {registerDeadlineRoutes} from '../../../apps/server/src/http/deadline-routes'

export async function classroomHttp(extend?:(f:ReturnType<typeof testApp>)=>void,createExtra:Record<string,unknown>={}){
  const previousKey=process.env.OPERATION_INTENT_KEY
  process.env.OPERATION_INTENT_KEY='fixture-only-environment-key-for-tests-32bytes'
  const f=testApp()
  registerLiveRoutes(f.entries,f.db,f.queue);registerViewRoutes(f.entries,f.db);registerUnitRoutes(f.entries,f.db,f.queue);registerScoringRoutes(f.entries.teacher,f.db,f.queue);registerEndRoute(f.entries.teacher,f.db,f.queue);registerBonusRoutes(f.entries,f.db);registerDeadlineRoutes(f.entries.teacher,f.db,f.queue)
  try{
    extend?.(f)
    const owner=await f.account(),other=await f.account()
    const body={name:'006串接測試',requestId:randomUUID(),rulesVersion:'classroom-v1',...createExtra}
    const created=createExtra.rulesEdition===2?(await f.req('/teacher/activities',body,owner.cookie)).json():await seedHistoricalActivity(f.db,owner.cookie,body)
    const id=created.activityId as string,activityCode=created.activityCode as string
    return {...f,id,activityCode,owner,other,
      async put(path:string,body:object,cookie=owner.cookie){return f.entries.teacher.inject({method:'PUT',url:path,payload:body,headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie}})},
      async addQuestion(question:Record<string,unknown>){const [a]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[id],mode:'get'}]);return f.req(`/teacher/activities/${id}/questions`,{...question,expectedRevision:a.revision,requestId:randomUUID()},owner.cookie)},
      async join(groupName:string,password='group-test-password',confirmCreate=true){return f.req('/student/activities/join',{activityCode,groupName,groupPassword:password,confirmCreate},undefined,'student')},
      async close(){try{await f.close()}finally{if(previousKey===undefined)delete process.env.OPERATION_INTENT_KEY;else process.env.OPERATION_INTENT_KEY=previousKey}}
    }
  }catch(error){await f.close();if(previousKey===undefined)delete process.env.OPERATION_INTENT_KEY;else process.env.OPERATION_INTENT_KEY=previousKey;throw error}
}
export function responseCookie(response:{cookies:{name:string;value:string}[]}){return response.cookies.map(c=>`${c.name}=${c.value}`).join('; ')}
