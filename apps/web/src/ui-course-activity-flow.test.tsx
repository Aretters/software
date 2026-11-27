// @vitest-environment jsdom
import {afterEach,expect,test,vi} from 'vitest'
import {validateActivity} from './student/CourseActivity'
import {parseRoute} from './navigation/route'

afterEach(()=>vi.unstubAllGlobals())
test('course restoration validates the current group with reads only',async()=>{
 const replies=[{activityId:'a',courseId:'c',groupId:'g',groupName:'甲'},{course:{id:'c',name:'自然'},role:'student',myGroup:{groupId:'g'},activities:[{activityId:'a',name:'練習'}]}]
 const fetch=vi.fn(async()=>Response.json(replies.shift()))
 vi.stubGlobal('fetch',fetch)
 expect(await validateActivity('c','a')).toMatchObject({activityName:'練習'})
 expect(fetch.mock.calls).toHaveLength(2)
})
test('course mismatch blocks restoration before any activity read',async()=>{
 const fetch=vi.fn(async()=>Response.json({activityId:'a',courseId:'other',groupId:'g',groupName:'甲'}))
 vi.stubGlobal('fetch',fetch)
 expect(await validateActivity('c','a')).toBeUndefined()
 expect(fetch).toHaveBeenCalledTimes(1)
})
test('activity destinations keep projection priority and require both course IDs',()=>{
 expect(parseRoute('/student?courses=1&screen=course-activity&courseId=c&activity=a')).toMatchObject({screen:'course-activity',activityId:'a'})
 expect(parseRoute('/student?courses=1&screen=course-activity&courseId=c').error).toBeTruthy()
 expect(parseRoute('/student?leaderboard=a&history=1').view).toBe('public')
})
