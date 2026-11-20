import {useState} from 'react';
import {errorMessage} from '../api/request';
export function CsvDownload({id,path,label}:{id:string;path?:string;label?:string}) {
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function download(){
  if(busy)return;setBusy(true);setError('');
  try{
   const response=await fetch(path??`/teacher/activities/${encodeURIComponent(id)}/results.csv`,{credentials:'same-origin',cache:'no-store'});
   if(!response.ok){const body=await response.json().catch(()=>null);throw new Error(body?.message??'無法下載，請重新登入或稍後重試')}
   if(!response.headers.get('Content-Type')?.startsWith('text/csv'))throw new Error('下載格式不正確，請重試');
   const blob=await response.blob(),url=URL.createObjectURL(blob);const anchor=document.createElement('a');
   try{anchor.href=url;anchor.download='classroom-results.csv';document.body.append(anchor);anchor.click()}finally{anchor.remove();URL.revokeObjectURL(url)}
  }catch(error){setError(errorMessage(error))}finally{setBusy(false)}
 }
 return <section aria-label="結果下載"><button className="secondary" disabled={busy} onClick={()=>{void download()}}>{busy?'正在準備下載…':label??'下載結果 CSV'}</button>{error&&<p role="alert">{error}</p>}</section>;
}
