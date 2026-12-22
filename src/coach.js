import {setCount,segments,timedPlan} from './programs-core.js';
import {target,need,advance,records,progression,budget} from './coach-core.js';
import './coach.css';

const sessions=new WeakMap();
const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
const format=x=>x.reps==null?'✓':(x.weight!=null?x.weight+'×':x.timed?'':'BW×')+x.reps+(x.timed?'s':'');
const leftTime=u=>u.end?Math.max(0,Math.ceil((u.end-Date.now())/1000)):u.pause;
function runClock(u,s){
  clearInterval(u.timer);
  const tick=()=>{
    const n=leftTime(u), el=document.getElementById('pg-s-'+s.id)?.querySelector('.pg-clock');
    if(el)el.textContent=n?clock(n):'Ready';
    if(!n){clearInterval(u.timer);u.end=0;u.pause=0;
      const b=el?.closest('.pg-rest')?.querySelector('[data-cmd="pause"]');if(b)b.textContent='Start';}
  };
  u.timer=setInterval(tick,400);tick();
}
function sheet(title,body,submit,label='Save'){
  const d=document.createElement('dialog');d.className='pg-sheet';
  d.innerHTML='<form><div class="pg-flex"><strong></strong><button type="button" aria-label="Close">×</button></div>'+body+'<button type="submit" class="pg-solid">'+label+'</button></form>';
  d.querySelector('strong').textContent=title;
  d.querySelector('button').onclick=()=>d.close();
  d.onclose=()=>d.remove();
  d.querySelector('form').onsubmit=e=>{e.preventDefault();if(submit(Object.fromEntries(new FormData(e.target)))!==false)d.close()};
  document.body.append(d);d.showModal();return d;
}
const options=(values,v)=>values.map(x=>'<option '+(String(v)===String(x)?'selected':'')+'>'+x+'</option>').join('');
export function coach(ctx,p,s,si){
  const {esc,PG,lk,recOf,redraw,saveSoon,toast,adapter,planText,valid,complete}=ctx;
  const id=PG.clientId, list=PG.logs[id]||[],date=recOf(s).date;
  if(!sessions.has(s))sessions.set(s,{alt:true,undo:[],pause:0,end:0,mode:'lines',serial:0});
  const u=sessions.get(s);
  const rows=s.rows, book=p.coachBook||{}, meta=book[s.id]||{}, info=r=>meta.rows?.[r.id]||{};
  const here=list.filter(x=>x.session_id===s.id), sets=rows.map(r=>here.filter(x=>x.row_id===r.id&&x.done).sort((a,b)=>a.set_no-b.set_no));
  const left=rows.map((r,i)=>r.name?need(r,sets[i]):0);
  const assigned=rows.findIndex(r=>r.name&&r.id===u.row);
  const i=assigned>=0?assigned:left.some(Boolean)?left.findIndex(Boolean):rows.findIndex(r=>r.name);
  const r=rows[i]; if(!r)return {html:()=>'',act:()=>{}};
  const logAt=(j,k)=>here.find(x=>x.row_id===rows[j].id&&x.set_no===k);
  const nextNo=j=>{let n=1;while(logAt(j,n)?.done)n++;return n};
  const no=nextNo(i), draft=u.draft||target(r,no-1);
  const rests=rows.map(x=>info(x).rest??90);
  const calc=budget(rows,left,rests,meta.minutes);
  const old=list.filter(x=>x.done&&x.session_id!==s.id&&String(x.logged_on).slice(0,10)<date);
  const previous=j=>old.filter(x=>lk(x.ex_name)===lk(rows[j].name)).sort((a,b)=>String(b.logged_on).localeCompare(String(a.logged_on))||a.set_no-b.set_no);
  const past=previous(i),last=past.filter(x=>x.logged_on===past[0]?.logged_on);
  const history=Object.values(book).filter(x=>x.date<date).sort((a,b)=>b.date.localeCompare(a.date))
    .flatMap(x=>Object.values(x.rows||{})).filter(x=>lk(x.name)===lk(r.name));
  const memory=history.find(x=>x.note);
  const note=info(r).note||memory?.note||r.note||'';
  const low=meta.sleep==='Poor'||meta.energy==='Low'||meta.soreness==='High';
  const hint=progression(r,sets[i].length?sets[i]:last,sets[i].length?info(r).rir:book[last[0]?.session_id]?.rows?.[last[0]?.row_id]?.rir,low);
  const awards=rows.map((x,j)=>sets[j].length?records(previous(j),sets[j]):[]);
  const groups=segments(rows).filter(g=>g.L&&g.end>g.start);
  const btn=(cmd,label,cls='',args='')=>`<button type="button" class="${cls}" data-act="pg-coach" data-s="${si}" data-cmd="${cmd}" ${args}>${label}</button>`;
  const recap=()=>[s.name+' · '+date,sets.flat().length+' sets completed',...rows.flatMap((x,j)=>sets[j].length?[x.name+' · '+sets[j].map(format).join(', '),...awards[j]]:[])].join('\n');
  function html(){
    const nav=`<div class="pg-tabs">${['grid','focus','lines'].map(m=>btn(m,m==='lines'?'Type':m[0].toUpperCase()+m.slice(1),u.mode===m?'sel':'','aria-pressed="'+(u.mode===m)+'"')).join('')}</div>`;
    if(u.mode==='lines')return `<div class="pg-entry-guide">Weight × reps <span>One space between sets</span></div>`;
    if(ctx.hasDraft)return nav+'<div class="small">Finish the highlighted entry in Lines to continue.</div>';
    if(!complete)return nav+'<div class="small muted">Waiting for workout history. Reopen this client if loading fails.</div>';
    const grid=rows.map((x,j)=>{
      if(!x.name)return '';
      const group=groups.find(g=>g.start===j);
      const n=Math.max(setCount(x),...sets[j].map(l=>l.set_no));
      const cells=Array.from({length:n},(_,k)=>{
        const l=logAt(j,k+1), t=target(x,k), on=l?.done;
        const label=on?format(l):t.custom||!t.reps?'+ Set '+(k+1):format(t);
        return btn('cell',esc(label),on?'logged':(left[i]?i:left.findIndex(Boolean))===j&&k+1===nextNo(j)?'current':'',`data-j="${j}" data-n="${k+1}" aria-label="${esc(x.name)} set ${k+1} · ${on?'Edit':'Log'} ${esc(label)}"`);
      }).join('');
      return `${group?'<div class="pg-tag">↔ Superset · '+(u.alt?'alternating':'straight sets')+'</div>':''}<div class="pg-lift ${i===j?'chosen':''}"><div class="pg-flex">${btn('pick','<em>'+esc(x.group||j+1)+'</em> '+esc(x.name),'pg-pick','data-j="'+j+'"')}${btn('edit','Edit','','data-j="'+j+'"')}</div>
        <div class="pg-cells" style="--cols:${Math.min(4,n)}">${cells}</div>
        ${awards[j].length?'<div class="pg-award">★ '+esc(awards[j].join(' · '))+'</div>':''}</div>`;
    }).join('');
    const step=(label,k,v)=>`<div><small>${label}</small><strong>${v??(k==='w'?'BW':'–')}</strong><div class="pg-flex">${btn(k+'-', '−','','aria-label="Decrease '+label+'"')}${btn(k+'+', '+','','aria-label="Increase '+label+'"')}</div></div>`;
    const focus=`<div class="pg-focus"><div class="pg-tag">${esc(r.group)} · ${left[i]?'Set '+no+' of '+setCount(r):'Complete'}</div><h2>${esc(r.name)}</h2><small>${esc(planText(r))}</small>
      <div class="pg-values">${step('Weight · lb','w',draft.weight)}${step(timedPlan(r)?'Seconds':'Reps','r',draft.reps)}</div>
      ${btn('log',left[i]?'✓ Log set '+no:'Add extra set','pg-solid')}${btn('edit','Review sets','','data-j="'+i+'"')}</div>`;
    const changed=u.serial!==u.aiVersion;
    const peaks=new Map();
    for(const x of past){
      if(x.timed||!(x.weight>0)||(!peaks.has(x.logged_on)&&peaks.size>=5))continue;
      peaks.set(x.logged_on,Math.max(peaks.get(x.logged_on)||0,+x.weight));
    }
    const points=Array.from(peaks.values()).reverse(),base=Math.min(...points),spread=Math.max(...points)-base;
    const spark=points.length<2?'':`<div class="pg-spark"><small>Top load · ${points.length} visits · ${points[0]} → ${points.at(-1)} lb</small><svg viewBox="0 0 90 28" role="img" aria-label="Previous top loads in pounds: ${points.join(', ')}"><polyline points="${points.map((v,a)=>[3+84*a/(points.length-1),spread?24-(v-base)*20/spread:14].join(',')).join(' ')}"/></svg></div>`;
    return nav+`<div class="pg-console" aria-busy="${!!u.busy}">
      <div class="pg-flex pg-quick">${btn('check',meta.energy?'Energy · '+esc(meta.energy):'Check in')}${btn('budget',meta.minutes!=null?meta.minutes+' min limit':'~'+calc.full+' min left')}${groups.length?btn('alt',u.alt?'↔ Auto':'Straight sets','','aria-pressed="'+u.alt+'"'):''}</div>
      ${meta.minutes!=null?`<div class="pg-tip">~${calc.minutes} min · ${rows.map((x,j)=>left[j]?esc(x.group||x.name)+' × '+calc.keep[j]:'').filter(Boolean).join(' · ')||'Complete'}<br>Suggested remaining sets. Original plan retained.</div>`:''}
      <div class="pg-rest pg-flex">${btn('rest','Rest · <b class="pg-clock">'+(leftTime(u)?clock(leftTime(u)):'Ready')+'</b>')}${btn('plus','+15s')}${btn('pause',u.end?'Pause':u.pause?'Resume':'Start')}${btn('undo','↶ Undo','',u.undo.length?'':'disabled')}</div>
      ${u.mode==='focus'?focus:''}
      <div class="pg-insight"><div class="pg-flex"><b>${esc(r.name)}</b>${btn('note',info(r).rir!=null?info(r).rir+' RIR · Note':'RIR + note')}</div>
      ${last.length?'<small>Last · '+esc(last.map(format).join(' · '))+'</small>':''}
      ${spark}
      ${u.mode==='focus'&&awards[i].length?'<div class="pg-award">★ '+esc(awards[i].join(' · '))+'</div>':''}
      ${note?'<div class="pg-memory">'+(info(r).note?'Today':memory?'Last note':'Cue')+' · '+esc(note)+'</div>':''}
      <div>${esc(hint)}</div>
      ${u.ai&&!changed?'<div class="pg-memory">'+esc(u.ai)+'</div>':''}
      <div class="pg-flex">${btn('ai',u.pending?'Thinking…':u.live?'Stop live AI':'✦ Coach', '',u.pending&&!u.live?'disabled':'')}${btn('review','Review & recap →')}</div></div>
      ${u.mode==='grid'?grid:rows.map((x,j)=>x.name&&i!==j?btn('pick',esc(x.name)+' · '+sets[j].length+'/'+setCount(x),'pg-other','data-j="'+j+'"'):'').join('')}
      <div class="pg-flex pg-legend"><span>Solid = logged · Tap to log or edit</span><span role="status">${u.busy?'Saving…':u.status||''}</span></div></div>`;
  }
  function change(patch,row){
    if(!valid())return;
    const store=p.coachBook??={}, m=store[s.id]??={};
    m.date=date;
    if(row){m.rows??={};m.rows[row.id]={...m.rows[row.id],name:row.name,...patch};}
    else Object.assign(m,patch);
    if(PG.savedAt)delete PG.savedAt[s.id];
    saveSoon(p);refresh();
  }
  function refresh(carry=null){
    u.serial++;u.draft=carry;
    if(valid())redraw();
    clearTimeout(u.request);
    if(u.live)u.request=setTimeout(()=>{if(valid()&&u.live)coach(ctx,p,s,si).askAI()},1200);
  }
  async function askAI(){
    if(!valid()||!adapter.ai)return;
    const version=++u.serial;
    u.pending=true;redraw();
    try{
      const result=await adapter.ai({action:'sessioncoach',snapshot:{
        lift:r.name,plan:planText(r),last:last.map(format),now:sets[i].map(format),rir:info(r).rir,
        readiness:[meta.sleep,meta.energy,meta.soreness],minutes:meta.minutes,estimated:calc.full,
        remaining:rows.map((x,j)=>[x.name,left[j]]),guidance:hint}});
      if(version===u.serial){u.ai=String(result.result.tip).slice(0,480);u.aiVersion=version;}
    }catch{u.live=false;u.ai='AI unavailable. Local guidance is still active.';u.aiVersion=version;}
    finally{if(version===u.serial||!u.live)u.pending=false;if(valid())redraw();}
  }
  async function write(j,k,value,undo=false){
    if(!valid()||u.busy||!complete||PG.saving)return;
    const row=rows[j],before=logAt(j,k);
    const prev=before?{done:before.done,reps:before.reps,weight:before.weight,timed:!!before.timed,logged_on:before.logged_on}:{done:false,reps:null,weight:null,timed:false};
    const entry={program_id:p.id,session_id:s.id,row_id:row.id,set_no:k,client_id:p.clientId,ex_name:row.name,logged_on:date,
      done:true,reps:value.reps,weight:value.weight,timed:!!value.timed};
    if(value.done!==undefined)Object.assign(entry,value);
    let carry=null;u.busy=true;redraw();
    try{
      await adapter.saveLogs([entry],p.shared?p.ownerId:undefined);
      const arr=PG.logs[id], existing=arr.find(x=>x.session_id===s.id&&x.row_id===row.id&&x.set_no===k);
      if(existing)Object.assign(existing,entry,{source:'trainer'});else arr.push({...entry,source:'trainer'});

      if(undo)u.undo.pop();else u.undo.push({row:row.id,k,prev,entry});
      u.status='✓ Saved';if(PG.savedAt)delete PG.savedAt[s.id];
      if(!undo&&entry.done&&!prev.done){
        const counts=left.slice();counts[j]=Math.max(0,counts[j]-1);
        const next=advance(rows,j,counts,u.alt);
        if(u.mode==='focus'&&next===j)carry={...target(row,k),weight:entry.weight};u.row=rows[next]?.id||row.id;u.pause=0;u.end=rests[j]?Date.now()+rests[j]*1000:0;
        runClock(u,s);
      }else{u.row=row.id;if(undo){u.end=u.pause=0;clearInterval(u.timer);}}
    }catch{u.status='Not saved';toast('Set not saved. Check your connection and try again.');}
    finally{u.busy=false;refresh(carry);}
  }
  function edit(j,k){
    const x=rows[j], t=target(x,k-1), saved=logAt(j,k), val=saved?.done?saved:t;
    const nums=Array.from({length:Math.max(setCount(x),...sets[j].map(l=>l.set_no))+1},(_,a)=>a+1);
    const d=sheet(x.name,`<label>Set<select name="set">${nums.map(n=>'<option value="'+n+'" '+(n===k?'selected':'')+'>'+n+' · '+(logAt(j,n)?.done?format(logAt(j,n)):'planned')+'</option>').join('')}</select></label>
      <label>Weight in lb · blank for bodyweight<input type="number" min="0" step="any" name="weight" value="${esc(val.weight??'')}"></label>
      <label>${t.timed?'Seconds':'Reps'}<input type="number" min="1" step="1" required name="reps" value="${esc(val.reps??'')}"></label>
      ${saved?.done?'<button type="button" class="pg-remove">Remove this set</button>':''}`,
      a=>write(j,k,{weight:a.weight===''?null:+a.weight,reps:+a.reps,timed:t.timed}),'Save set');
    d.querySelector('select').onchange=e=>{d.close();edit(j,+e.target.value)};
    if(saved?.done)d.querySelector('.pg-remove').onclick=()=>{d.close();write(j,k,{done:false,reps:null,weight:null,timed:false})};
  }
  function act(el){
    const cmd=el.dataset.cmd,j=+el.dataset.j,k=+el.dataset.n;
    if(u.busy||!valid())return;
    if(ctx.hasDraft&&cmd!=='lines'){toast('Finish the entry in Lines first.');return;}
    if(['grid','focus','lines'].includes(cmd)){u.mode=cmd;u.draft=null;if(cmd==='lines'){u.live=false;u.undo=[];u.serial++;u.pending=false;}redraw();return;}
    if(!complete)return;
    switch(cmd){
      case 'openai':u.mode='grid';redraw();act({dataset:{cmd:'ai'}});return;
      case 'pick':u.row=rows[j].id;refresh();
        document.getElementById('pg-s-'+s.id)?.querySelector('.pg-focus,.pg-insight')?.scrollIntoView({block:'center'});return;
      case 'alt':u.alt=!u.alt;break;
      case 'pause':if(u.end){u.pause=leftTime(u);u.end=0;clearInterval(u.timer);}else{u.end=Date.now()+(u.pause||rests[i]||90)*1000;runClock(u,s);}break;
      case 'plus':if(u.end)u.end+=15000;else u.pause+=15;break;
      case 'rest':return sheet('Rest after '+r.name,`<label>Seconds · 0 disables auto-start<input type="number" name="rest" required min="0" max="3600" value="${rests[i]}"></label>`,a=>{u.end=u.pause=0;clearInterval(u.timer);change({rest:+a.rest},r)});
      case 'note':return sheet(r.name,`<label>Reps in reserve on the latest set<select name="rir">${options(['Unknown',0,1,2,3,4,5],info(r).rir??'Unknown')}</select></label><label>Trainer note<textarea name="note" maxlength="500" rows="4">${esc(info(r).note||'')}</textarea></label><small>Visible to trainers with access to this program. Excluded from the client recap.</small>`,a=>change({rir:a.rir==='Unknown'?null:+a.rir,note:a.note.trim()},r));
      case 'check':return sheet('Readiness check',Object.entries({sleep:['Good','Fair','Poor'],energy:['High','Moderate','Low'],soreness:['Low','Moderate','High']}).map(([key,v])=>`<label>${key[0].toUpperCase()+key.slice(1)}<select name="${key}">${options(['Unknown',...v],meta[key]||'Unknown')}</select></label>`).join(''),a=>change(a));
      case 'budget':return sheet('Time remaining',`<label>Minutes · clear to remove the limit<input name="time" type="number" min="1" max="300" value="${meta.minutes??''}"></label><small>Estimates use 45 seconds per set or the planned hold, plus rest. Reapply as the available time changes. Keeps superset rounds together.</small>`,a=>change({minutes:a.time?+a.time:null}),'Suggest remaining sets');
      case 'ai':if(u.live){u.live=false;clearTimeout(u.request);u.serial++;u.pending=false;break;}
        return sheet('Session coach','<p>Local guidance updates with each set. Live AI sends lift names, numbers, RIR, readiness and time estimates to the configured AI service after changes. No client name or trainer notes are included.</p><label><select name="mode"><option>Ask once</option><option>Live updates</option></select></label>',a=>{u.live=a.mode==='Live updates';askAI()},'Get coaching cue');
      case 'review':{
        const d=sheet('Review session',`<small>Editable client recap. Nothing is sent automatically.</small><textarea rows="9" id="pg-recap">${esc(recap())}</textarea><div role="status"></div>`,()=>{
          const box=d.querySelector('textarea');box.select();
          Promise.resolve().then(()=>navigator.clipboard.writeText(box.value)).then(()=>d.close(),()=>d.querySelector('[role=status]').textContent='Text selected. Use Copy on your device.');return false;
        },'Copy approved recap');return;}
      case 'edit':return edit(j,Math.min(nextNo(j),setCount(rows[j])));
      case 'cell':{
        const t=target(rows[j],k-1);
        if(logAt(j,k)?.done||t.custom||!t.reps)return edit(j,k);
        return write(j,k,t);}
      case 'w+':case 'w-':case 'r+':case 'r-':{
        const weight=cmd[0]==='w',key=weight?'weight':'reps',v=(draft[key]||0)+(cmd[1]==='+'?1:-1)*(weight?5:1);
        u.draft={...draft,[key]:Math.max(weight?0:1,v),custom:weight?false:draft.custom};
        if(!u.draft.weight)u.draft.weight=null;break;}
      case 'log':if(!draft.reps||draft.custom)return edit(i,no);return write(i,no,draft);
      case 'undo':{
        const last=u.undo.at(-1);if(!last)return;
        const idx=rows.findIndex(x=>x.id===last.row),cur=idx>=0&&logAt(idx,last.k);
        if(!cur||['reps','done','weight','logged_on','timed'].some(key=>cur[key]!==last.entry[key])){u.undo=[];toast('Set changed. Review it before editing.');break;}
        return write(idx,last.k,last.prev,true);}
    }
    redraw();
  }
  const tools=()=>`<div class="pg-extra">${btn('grid','Grid')}${btn('focus','Focus')}${btn('check','Check in')}${btn('review','Review & recap')}${btn('openai','AI coach')}</div>`;
  return {html,act,askAI,tools,lines:u.mode==='lines',busy:u.busy};
}
