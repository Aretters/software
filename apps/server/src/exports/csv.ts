import type {ResultsSnapshot} from '../activity/results-resolver.ts';
export function csvCell(value:string|number|null):string {
 if(typeof value==='number')return String(value);
 let text=value??'';
 if(/^[\s\p{Cc}]*[=+\-@−]/u.test(text))text="'"+text;
 return /[",\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
}
export function resultsCsv(snapshot:ResultsSnapshot):string {
 if(snapshot.rulesVersion==='classroom-v1'){
  const rows:(string|number|null)[][]=[['題號','組別','答案','原收件順位','最快送出','正式結果狀態','正式勝者','判定','下注','押注分','搶答分','合計','待確認原因','結果版本']];
  for(const q of snapshot.questions){if(!q.submissions.length)rows.push([q.questionNo,'','',null,'',q.state,'','','',0,0,0,'',snapshot.resultRevision]);for(const [i,s] of q.submissions.entries())rows.push([q.questionNo,s.groupName,s.answerText,i+1,q.originalFirst?.groupName??'',q.state,q.winner?.groupName??'',s.status,s.wager,s.wagerScore??0,s.speedScore??0,s.score,s.pendingSpeedReason??'',snapshot.resultRevision])}
  return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
 }
 const rows:(string|number|null)[][]=[['題號','組別','答案','原收件順位','原首收組','正式結果狀態','正式勝者','判定','下注','分數','結果版本']];
 for(const q of snapshot.questions){
  if(!q.submissions.length)rows.push([q.questionNo,'','',null,'',q.state,'','','',null,snapshot.resultRevision]);
  for(const [index,s] of q.submissions.entries()) rows.push([q.questionNo,s.groupName,s.answerText,index+1,q.originalFirst?.groupName??'',q.state,q.winner?.groupName??'',s.status,s.wager,s.score,snapshot.resultRevision]);
 }
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
