import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve,join,dirname} from 'node:path'
import {request} from 'node:http'
import {randomBytes} from 'node:crypto'

const root=resolve('.'),temporary=await mkdtemp(join(tmpdir(),'classroom-entry-'))
function probe(port:number,path:string,host=`127.0.0.1:${port}`):Promise<number>{return new Promise((done,reject)=>{const req=request({host:'127.0.0.1',port,path,headers:{host},timeout:1000},res=>{res.resume();res.on('end',()=>done(res.statusCode??0))});req.on('error',reject);req.on('timeout',()=>req.destroy(Error('timeout')));req.end()})}
try{
  for(const mode of ['local','cloud'] as const){
    const env={...process.env,DATABASE_PATH:join(temporary,mode+'.sqlite'),STUDENT_HOST:'127.0.0.1',TEACHER_PORT:'4195',STUDENT_PORT:'4196',PORT:'4197',PUBLIC_ORIGIN:mode==='cloud'?'https://classroom.example':'',OPERATION_INTENT_KEY:randomBytes(32).toString('hex'),GOOGLE_OAUTH_CLIENT_ID:'',GOOGLE_OAUTH_CLIENT_SECRET:''}
    const child=spawn(process.execPath,['--experimental-strip-types','apps/server/src/main.ts'],{cwd:root,env,stdio:'ignore',windowsHide:true})
    let childError=false;child.once('error',()=>{childError=true})
    try{
      const port=mode==='cloud'?4197:4195,host=mode==='cloud'?'classroom.example':`127.0.0.1:${port}`
      let ready=false
      for(let i=0;i<50;i++){if(childError||child.exitCode!==null)throw Error(mode+' main exited');try{ready=(await probe(port,mode==='cloud'?'/healthz':'/',host))===200}catch{}if(ready)break;await new Promise(r=>setTimeout(r,100))}
      if(!ready)throw Error(mode+' main did not start')
      if(await probe(port,'/teacher/session',host)!==401)throw Error(mode+' teacher auth smoke failed')
      if(await probe(mode==='cloud'?4197:4196,'/student/session',mode==='cloud'?host:'127.0.0.1:4196')!==401)throw Error(mode+' student auth smoke failed')
      console.log(JSON.stringify({mode,actualMain:true,page:200,teacherSession:401,studentSession:401,google:'not-used'}))
    }finally{if(child.exitCode===null){const ended=new Promise<void>(r=>child.once('exit',()=>r()));child.kill();await ended}}
  }
}finally{
  // Delete only the exact temporary directory created above, never workspace data.
  if(dirname(resolve(temporary))!==resolve(tmpdir())||!temporary.split(/[\\/]/).at(-1)?.startsWith('classroom-entry-'))throw Error('Unsafe temporary path')
  await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100})
}
