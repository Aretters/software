export type ClusterAnswer={groupId:string;answerText:string;receiptSeq:number};
export function normalizeAnswer(text:string){return text.normalize('NFKC').trim().replace(/\p{White_Space}+/gu,' ').replace(/[A-Z]/g,c=>c.toLowerCase())}
function compare(a:string,b:string){const aa=Array.from(a,c=>c.codePointAt(0)!),bb=Array.from(b,c=>c.codePointAt(0)!);for(let i=0;i<Math.min(aa.length,bb.length);i++)if(aa[i]!==bb[i])return aa[i]-bb[i];return aa.length-bb.length}
export function similar(a:string,b:string){const x=Array.from(a),y=Array.from(b),max=Math.max(x.length,y.length);if(!max)return true;if(!x.length||!y.length)return false;let row=Array.from({length:y.length+1},(_,i)=>i);for(let i=1;i<=x.length;i++){const next=[i];for(let j=1;j<=y.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(x[i-1]!==y[j-1]));row=next}return 100*(max-row[y.length])>=85*max}
export function clusterAnswers(answers:ClusterAnswer[],approximate:boolean){
 const buckets=new Map<string,ClusterAnswer[]>();for(const a of answers){const key=normalizeAnswer(a.answerText),list=buckets.get(key)??[];list.push(a);buckets.set(key,list)}
 const exactGroups=[...buckets].sort(([a],[b])=>compare(a,b)).map(([normalized,answers])=>({normalized,answers:answers.sort((a,b)=>a.receiptSeq-b.receiptSeq||compare(a.groupId,b.groupId))}));
 const reason=answers.length>200?'too_many_answers':exactGroups.some(g=>Array.from(g.normalized).length>128)?'answer_too_long':null;
 const groups:number[][]=[];
 if(approximate&&!reason)for(let i=0;i<exactGroups.length;i++){const group=groups.find(g=>g.every(j=>similar(exactGroups[i].normalized,exactGroups[j].normalized)));if(group)group.push(i);else groups.push([i])}
 return {analysisVersion:'cluster-v1',exactGroups,suggestedGroups:groups.map(g=>g.map(i=>exactGroups[i].normalized)),totalCount:answers.length,approximateComplete:approximate?!reason:true,reason:approximate?reason:null};
}
