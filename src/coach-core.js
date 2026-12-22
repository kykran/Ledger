// Session calculations never change the written program.
import { setCount, repsFor, timedPlan, segments } from './programs-core.js';

export function target(r,k){
  const text=String(r.weight||'').trim();
  return {weight:/^\d+(?:\.\d+)?(?:\s*lbs?)?$/i.test(text)?parseFloat(text):null,
    reps:repsFor(r,k),timed:timedPlan(r),custom:!!text&&!/^\d+(?:\.\d+)?(?:\s*lbs?|bw)?$/i.test(text)&&!/^bw$/i.test(text)};
}
export function need(r,logs){
  return Math.max(0,setCount(r)-logs.filter(x=>x.done).length);
}
export function advance(rows,i,remaining,alternate){
  const g=segments(rows).find(g=>i>=g.start&&i<=g.end);
  if(alternate&&g&&g.L&&g.end>g.start){
    for(let j=i+1;j<=g.end;j++)if(remaining[j])return j;
    for(let j=g.start;j<=i;j++)if(remaining[j])return j;
  }
  if(remaining[i])return i;
  const next=remaining.findIndex((n,j)=>j>i&&n);
  return next<0?remaining.findIndex(Boolean):next;
}
export function records(past,now){
  const valid=x=>x.done&&x.reps>0&&!x.timed;
  const old=past.filter(valid), cur=now.filter(valid);
  if(!old.length||!cur.length)return [];
  const awards=[],max=(arr,key)=>arr.reduce((a,x)=>Math.max(a,Number(x[key])||0),0);
  const weighed=old.filter(x=>x.weight>0);
  if(weighed.length&&max(cur,'weight')>max(old,'weight'))awards.push('Load PR · '+max(cur,'weight')+' lb');
  for(const x of cur){
    const same=old.filter(y=>Number(x.weight)===Number(y.weight));
    if(same.length&&x.reps>max(same,'reps')){awards.push('Rep PR · '+max(cur.filter(y=>Number(x.weight)===Number(y.weight)),'reps')+' @ '+(x.weight||'BW'));break;}
  }
  const totals=new Map();
  for(const x of weighed)totals.set(x.session_id,(totals.get(x.session_id)||0)+x.weight*x.reps);
  if(totals.size&&cur.reduce((a,x)=>a+(x.weight||0)*x.reps,0)>Math.max(...totals.values()))awards.push('Volume PR');
  return awards;
}
export function progression(r,logs,rir,low){
  const done=logs.filter(l=>l.done);
  if(low)return 'Check in before increasing the load. Consider an easier set.';
  if(!done.length)return 'Start with the written target and check how it feels.';
  if(done.some(l=>!l.reps))return 'Add missing reps to compare with the plan.';
  if(timedPlan(r))return 'Compare hold time and quality before adding seconds.';
  const high=String(r.reps||'').match(/\d+\s*[-–]\s*(\d+)/);
  const hit=done.every(l=>{const n=high?+high[1]:repsFor(r,l.set_no-1);return n&&l.reps>=n;});
  if(!hit||rir===0)return 'Hold the load. Recheck technique and reps before progressing.';
  if(done.length<setCount(r))return 'On target. Finish the planned sets before increasing.';
  if(rir==null)return 'Target reached. Add final-set RIR for a next-session suggestion.';
  if(rir<2)return 'Repeat this load next time and aim for another rep in reserve.';
  const base=Math.min(...done.map(l=>+l.weight||0));
  if(!base)return 'Consider one more rep per set next time if form stays consistent.';
  const step=base>=100?5:2.5;
  return 'Next visit · consider '+(base+step)+' lb (+'+step+') if technique stays consistent.';
}
// Allocate in rounds, keeping pairs together. An estimate, never a plan edit.
export function budget(rows,left,rests,minutes){
  const keep=left.map(()=>0);
  let used=0, full=0, stopped=false;
  for(const g of segments(rows)){
    for(let n=0;n<Math.max(...left.slice(g.start,g.end+1));n++){
      const ids=[];
      for(let i=g.start;i<=g.end;i++)if(left[i]>n)ids.push(i);
      const cost=ids.reduce((a,i)=>a+rests[i]+(timedPlan(rows[i])?repsFor(rows[i],0)||45:45),0);
      full+=cost;
      if(minutes!=null&&used+cost>minutes*60)stopped=true;
      if(!stopped){used+=cost;ids.forEach(i=>keep[i]++);}
    }
  }
  return {keep,minutes:Math.ceil(used/60),full:Math.ceil(full/60)};
}
