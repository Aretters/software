import {describe,expect,it} from 'vitest'
import {parseRoute,routeHref,safeReturnTarget} from './route'

describe('010 route destinations',()=>{
  it('preserves public, history, course and activity precedence',()=>{
    expect(parseRoute('/teacher?leaderboard=a1&history=1&courses=1&screen=admin').view).toBe('public')
    expect(parseRoute('/student?history=1&courses=1&screen=account').view).toBe('history')
    expect(parseRoute('/teacher?courses=1&activity=a1').view).toBe('courses')
    expect(parseRoute('/teacher?activity=a1&work=questions')).toMatchObject({view:'activity',activityId:'a1',work:'questions'})
    expect(parseRoute('/')).toMatchObject({view:'landing',role:undefined})
  })
  it('accepts only destinations, never role or account claims',()=>{
    expect(parseRoute('/student?courses=1&screen=course&courseId=c1&role=teacher')).toMatchObject({role:'student',screen:'course',courseId:'c1'})
    expect(parseRoute('/teacher?source=sheet').source).toBe('sheet')
    expect(parseRoute('/teacher').source).toBe('manual')
  })
  it.each(['screen=nope','screen=course','screen=account&screen=home','work=bad','work=tools&work=monitor','courseId=../secret','courseId=a&courseId=b','source=nope'])('rejects malformed destination %s',query=>{
    const route=parseRoute('/teacher?courses=1&'+query)
    expect(route.error).toBeTruthy()
    expect(route.safeHref).toBe('/teacher?courses=1')
  })
  it('ignores teacher work on student activity and rejects unsafe return destinations',()=>{
    expect(parseRoute('/student?activity=a1&work=monitor').work).toBeUndefined()
    for(const url of ['https://evil.test','//evil.test','/teacher?courses=1','/student?returnTo=https://evil.test','/student?uid=secret'])expect(safeReturnTarget(url,'student')).toBeUndefined()
    expect(safeReturnTarget('/student?courses=1&screen=account','student')).toBe('/student?courses=1&screen=account')
  })
  it('builds internal hrefs while preserving the selected activity',()=>{
    expect(routeHref('/teacher?activity=a1&work=monitor',{work:'tools'})).toBe('/teacher?activity=a1&work=tools')
    expect(()=>routeHref('/teacher',{screen:'course'})).toThrow('目的地')
  })
})
