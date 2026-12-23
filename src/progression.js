import {plannedCopy,reviewableDraft,normalizeBlocks,newWeek} from "./programs-core.js";

const key=v=>String(v??"").trim().toLowerCase();
const check=(valid,message="The draft is incomplete. Try again.")=>{if(!valid)throw new Error(message);};
export function cycleWeeks(spec,result,library={}){
  const {days,weeks}=spec;
  check(Array.isArray(result?.sessions)&&result.sessions.length===days.length);
  const output=Array.from({length:weeks},(_,i)=>newWeek("Week "+(i+1)));
  days.forEach(({day,primary,source},i)=>{
    const session=result.sessions[i],rows=session.rows;
    check(session.day===day && Array.isArray(rows)&&rows.length>0,"The draft changed your schedule. Try again.");
    if(source)check(rows.length===source.rows.length,"An exercise was added or omitted. Try again.");
    else check(rows.length>=2 && primary.every((name,j)=>key(rows[j].name)===key(name)),"The two primary lifts must come first. Try again.");
    for(const row of rows)check(row.name?.trim()&&row.targets?.length===weeks);
    output.forEach((week,k)=>{
      const planned=rows.map((row,j)=>{
        const base=source?.rows[j],target=row.targets[k];
        if(base)check(key(base.name)===key(row.name),"The draft changed exercise order. Try again.");
        check(typeof target?.reps==="string"&&target.reps.trim()&&typeof target.weight==="string");
        if(!base)check(/^\d+$/.test(row.sets)&&+row.sets>0);
        const name=base?.name||primary[j]||row.name;
        return {...(base||{name,exId:library[key(name)]?.id,group:row.group,sets:row.sets,note:row.note}),
          reps:target.reps,weight:target.weight.trim()||base?.weight||""};
      });
      if(!source)normalizeBlocks(planned);
      week.sessions.push(plannedCopy({name:source?.name||session.name,homework:source?.homework,notes:source?.notes,rows:planned},{day}));
    });
  });
  check(reviewableDraft({weeks:output}),"Review failed. Please regenerate the draft.");
  return output;
}

// Local preview only. The hosted version requests targets from the trainer service.
export function sampleCycle({days,weeks,focus}){
  const extras=/mobility/i.test(focus)?["Hip Airplane","Wall Slide"]:/core/i.test(focus)?["Dead Bug","Pallof Press"]:["Cable Row","Split Squat","Side Plank"];
  return {flags:[],sessions:days.map(({day,source,primary})=>{
    const rows=source?.rows||[...new Set([...primary,...extras])].map((name,i)=>({name,group:["A","B","C1","C2","D"][i],sets:"3",reps:name==="Side Plank"?"30s":i<2?"6":"10"}));
    return {day,name:source?.name||primary.join(" + "),rows:rows.map(r=>({...r,targets:Array.from({length:weeks},(_,k)=>{
      const n=k+(source?1:0),weight=String(r.weight||""),reps=String(r.reps||"8");
      const load=/^\d+(\.\d+)?$/.test(weight)&&+weight>0;
      return {weight:load?String(+weight+2.5*n):weight,reps:load?reps:reps.replace(/^\d+(?=$| each|s$)/,x=>String(+x+n))};
    })}))};
  })};
}
