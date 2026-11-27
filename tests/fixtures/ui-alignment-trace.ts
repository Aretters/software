import {createHash} from 'node:crypto'
import {readdir,readFile} from 'node:fs/promises'
import {join,relative} from 'node:path'
export const scenarioIds=['owner-prepare','owner-answer','owner-results','ta-prepare','ta-answer','ta-results','student-course','student-answer'] as const
export type Counts={view:number;panel:number;course:number;other:number;writes:number}
export type ScenarioTrace={id:string;B:Counts;N:Counts;maxViewInFlight:number;etagPreserved:boolean;passed:boolean}
export type UITrace={schemaVersion:1;feature:'010';fixtureId:'ui010-v1';appRevision:string;scenarios:ScenarioTrace[];passed:boolean}
export async function productRevision(root='apps/web/src'){
 const paths:string[]=[]
 async function walk(folder:string){for(const entry of await readdir(folder,{withFileTypes:true})){const path=join(folder,entry.name);if(entry.isDirectory())await walk(path);else if(!/\.(test|spec)\./.test(entry.name))paths.push(path)}}
 await walk(root);const hash=createHash('sha256')
 for(const path of paths.sort()){hash.update(relative(root,path).replaceAll('\\','/'));hash.update('\0');hash.update(await readFile(path));hash.update('\0')}
 return hash.digest('hex')
}
