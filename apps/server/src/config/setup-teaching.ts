import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseEnv} from 'node:util'

export function ensureTeachingKey(path:string){
  const content=existsSync(path)?readFileSync(path,'utf8'):''
  const current=parseEnv(content).OPERATION_INTENT_KEY
  if(current&&Buffer.byteLength(current,'utf8')>=32&&current.trim())return 'existing'
  const empty=/^[ \t]*(?:export[ \t]+)?OPERATION_INTENT_KEY[ \t]*=[ \t]*(?:""|'')?[ \t]*(?:#.*)?$/m
  if(current!==undefined&&!empty.test(content))throw Error('現有 OPERATION_INTENT_KEY 不符合至少32 bytes的要求，請修正；原檔未變更')
  const line='OPERATION_INTENT_KEY='+randomBytes(32).toString('hex')
  writeFileSync(path,empty.test(content)?content.replace(empty,line):content+(content.endsWith('\n')||!content?'':'\n')+line+'\n',{encoding:'utf8',mode:0o600})
  return 'created'
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const result=ensureTeachingKey(resolve('.env.local'));console.log(result==='existing'?'006 安全設定已存在，保留原值。':'已建立006本機安全設定，請重新啟動服務；金鑰未顯示。')}
  catch(error){console.error(error instanceof Error?error.message:'無法寫入本機設定，請檢查資料夾權限');process.exitCode=1}
}
