import {test,expect} from 'vitest'
import {mkdtempSync,readFileSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseEnv} from 'node:util'
import {ensureTeachingKey} from '../../apps/server/src/config/setup-teaching'
test('local setup creates an environment-only key once and preserves other settings and restart identity',()=>{
  const directory=mkdtempSync(join(tmpdir(),'classroom-settings-')),path=join(directory,'.env.local')
  try{writeFileSync(path,'OTHER=fixture\nOPERATION_INTENT_KEY=\n');expect(ensureTeachingKey(path)).toBe('created');const first=readFileSync(path,'utf8');expect(parseEnv(first).OPERATION_INTENT_KEY).toHaveLength(64);expect(first).toContain('OTHER=fixture');expect(ensureTeachingKey(path)).toBe('existing');expect(readFileSync(path,'utf8')).toBe(first)}finally{unlinkSync(path);rmdirSync(directory)}
})
test('an invalid nonempty existing key is rejected without silently replacing any configuration',()=>{
  const directory=mkdtempSync(join(tmpdir(),'classroom-settings-')),path=join(directory,'.env.local')
  try{writeFileSync(path,'OPERATION_INTENT_KEY=short\n');expect(()=>ensureTeachingKey(path)).toThrow('原檔未變更');expect(readFileSync(path,'utf8')).toBe('OPERATION_INTENT_KEY=short\n')}finally{unlinkSync(path);rmdirSync(directory)}
})
