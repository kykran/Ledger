import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,budget,progression,records,target} from '../src/coach-core.js';
import {clientProgramView,copySession} from '../src/programs-core.js';
const rows=['A','B1','B2','C'].map((group,i)=>({name:'Lift '+i,group,sets:'3',reps:'8',weight:'30'}));
const log=(session_id,weight,reps,set_no=1)=>({session_id,weight,reps,set_no,done:true});
test('Round robin skips completed partners and honors straight sets',()=>{
 assert.equal(advance(rows,1,[0,2,3,3],true),2);
 assert.equal(advance(rows,2,[0,2,2,3],true),1);
 assert.equal(advance(rows,1,[0,2,3,3],false),1);
 assert.equal(advance(rows,1,[0,0,0,3],true),3);
 assert.equal(advance(rows,2,[0,0,0,0],true),-1);
});
test('Time estimates fit full rounds and do not mutate the plan',()=>{
 const result=budget(rows,[0,3,3,3],[90,90,90,90],10);
 assert.deepEqual(result.keep,[0,2,2,0]);assert.equal(result.minutes,9);
 assert.equal(rows[1].sets,'3');
});
test('No personal records for missing data, time or first visit',()=>{
 const sample=[log('s',100,8)];
 assert.deepEqual(records([],sample),[]);
 assert.deepEqual(records(sample,[log('t',null,null)]),[]);
 assert.deepEqual(records(sample,[{...log('t',200,30),timed:true}]),[]);
 assert.equal(records(sample,[log('t',105,8),log('t',100,10,2)]).length,3);
});
test('Progression is gated by completion, readiness, range and RIR',()=>{
 const r={...rows[0],reps:'8-10'},sets=[1,2,3].map(k=>log('a',30,10,k));
 assert.match(progression(r,sets,2,false),/32.5 lb/);
 assert.doesNotMatch(progression(r,sets,2,true),/32.5 lb/);
 assert.doesNotMatch(progression(r,sets.slice(1),2,false),/32.5 lb/);
 assert.doesNotMatch(progression(r,sets,0,false),/32.5 lb/);
 assert.doesNotMatch(progression(r,[...sets.slice(1),log('a',30,8)],3,false),/32.5 lb/);
});
test('Timed and custom load targets',()=>{
 assert.equal(target({...rows[0],reps:'30s'},0).timed,true);
 assert.equal(target({...rows[0],weight:'RPE 7'},0).custom,true);
 assert.equal(target({...rows[0],reps:'8,7,6'},2).reps,6);
});
test('Client projection and copied workouts omit coaching data',()=>{
 const s={id:'abc',name:'Day A',rows};
 const p={id:'p',weeks:[{id:'w',sessions:[s]}],coachBook:{abc:{note:'PRIVATE',energy:'Low'}}};
 const view=clientProgramView({client:{name:'Demo'},programs:[p],logs:[],exercises:[],measurements:[]});
 assert.ok(JSON.stringify(view).includes('Day A'));
 assert.ok(!JSON.stringify(view).includes('PRIVATE'));
 assert.ok(!JSON.stringify(view).includes('coachBook'));
 assert.notEqual(copySession(s).id,s.id);
});

import {parseSetLog} from '../src/programs-core.js';
test('Typed trainer logs always read weight first, including light loads',()=>{
  const plan={weightFirst:true,weight:15,reps:()=>8};
  assert.deepEqual(parseSetLog('215x3',plan),[{weight:215,reps:3}]);
  assert.deepEqual(parseSetLog('8x15 12.5×10 BWx8',plan),[{weight:8,reps:15},{weight:12.5,reps:10},{weight:null,reps:8}]);
  assert.equal(parseSetLog('3x5@215',plan).length,3);
  assert.equal(parseSetLog('30s',plan)[0].timed,true);
});

import {plannedCopy,reviewableDraft,workoutEmail} from '../src/programs-core.js';
test('Copy resets logs, dates and IDs, and keeps private details out of another client’s workout',()=>{
 const s={id:'source',name:'Lower',day:2,notes:'private',lines:['215x3'],byClient:true,
  rows:[{id:'row',name:'Squat',exId:'sq',sets:'4',reps:'5',weight:'185',group:'A',note:'private',done:true}]};
 const original=structuredClone(s);
 const dst=plannedCopy(s,{day:0,cross:true});
 assert.equal(dst.day,0);
 assert.notEqual(dst.id,s.id);
 assert.notEqual(dst.rows[0].id,s.rows[0].id);
 assert.equal(dst.rows[0].exId,'sq');
 assert.equal(dst.rows[0].sets,'4');
 assert.doesNotMatch(JSON.stringify(dst),/private|215|185|done|byClient/);
 assert.equal(plannedCopy(s,{cross:true,weights:true}).rows[0].weight,'185');
 assert.equal(plannedCopy(s).rows[0].note,'private');
 assert.equal(plannedCopy(s).day,undefined);
 assert.deepEqual(s,original);
});
test('Trainer review details stay out of client workouts and email',()=>{
 const s={name:'Upper',rows,summary:'AI review',prompt:'private',flags:['private']};
 const result={summary:'AI review',weeks:[{sessions:[s]}]};
 assert.ok(reviewableDraft(result));
 assert.equal(reviewableDraft({sessions:[{...s,notes:'Drafted with AI'}]}),false);
 assert.equal(reviewableDraft({sessions:[{...s,rows:[{name:'Row',note:'ChatGPT'}]}]}),false);
 assert.equal(reviewableDraft({sessions:[{rows:[]}]}),false);
 const session=plannedCopy(s);
 const email=workoutEmail({first:'A',trainer:'B',session});
 const view=clientProgramView({client:{name:'A'},programs:[{weeks:[{sessions:[session]}]}],logs:[],exercises:[],measurements:[]});
 for(const x of [session,email,view]){
  assert.match(JSON.stringify(x),/Upper/);
  assert.doesNotMatch(JSON.stringify(x),/AI review|private|prompt|flags/);
 }
});

import {linkUp,splitAt} from '../src/programs-core.js';
test('Record can join three exercises and split at either boundary without changing row identity or targets',()=>{
 const items=['A','B','C','D','E'].map((group,id)=>({group,id,weight:String(10*id),sets:'3',reps:'10'}));
 const original=structuredClone(items);
 const ids=items.slice();
 const groups=()=>items.map(x=>x.group);
 linkUp(items,3);
 assert.deepEqual(groups(),['A','B','C1','C2','D']);
 linkUp(items,4);
 assert.deepEqual(groups(),['A','B','C1','C2','C3']);
 splitAt(items,3);
 assert.deepEqual(groups(),['A','B','C','D1','D2']);
 splitAt(items,4);
 assert.deepEqual(items,original);
 items.forEach((r,i)=>assert.equal(r,ids[i]));
});

test('Each paste is independent and the clipboard retains the original plan',()=>{
 const source={name:'Strength',rows:structuredClone(rows)};
 const clipboard=plannedCopy(source);
 source.rows[0].sets='9';
 const first=plannedCopy(clipboard,{day:1,cross:true});
 first.rows[1].reps='25';
 const second=plannedCopy(clipboard,{day:3});
 assert.equal(second.rows[0].sets,'3');
 assert.equal(second.rows[1].reps,'8');
 assert.equal(first.rows[0].weight,'');
 assert.equal(second.rows[0].weight,'30');
 assert.equal(second.day,3);
 assert.equal(first.day,1);
 assert.equal(clipboard.day,undefined);
 assert.notEqual(first.id,second.id);
 assert.deepEqual(second.rows.map(x=>x.group),['A','B1','B2','C']);
 second.rows.forEach((row,i)=>assert.notEqual(row.id,first.rows[i].id));
});

import {cycleWeeks,sampleCycle} from '../src/progression.js';
test('Weight and reps keep the original structure, with blank logs and independent IDs',()=>{
 const source={name:'Day C',homework:true,rows:rows.map(r=>({...r,completed:[{weight:30,reps:8}]}))};
 const spec={weeks:1,days:[{day:0,source}]};
 const result=sampleCycle(spec);
 result.sessions[0].rows[0].sets='99';
 const next=cycleWeeks(spec,result)[0].sessions[0];
 assert.equal(next.day,0);
 assert.equal(next.homework,true);
 assert.equal(next.rows[0].sets,'3');
 assert.equal(next.rows[0].weight,'32.5');
 assert.equal(next.rows[0].completed,undefined);
 assert.equal(source.rows[0].weight,'30');
 assert.deepEqual(next.rows.map(r=>r.group),['A','B1','B2','C']);
 result.sessions[0].rows.reverse();
 assert.throws(()=>cycleWeeks(spec,result));
});
test('Rebuild requires two chosen primary lifts in order, every weekday and all weekly targets',()=>{
 const spec={weeks:4,focus:'Core',days:[{day:1,primary:['Squat','Bench']},{day:3,primary:['Deadlift','Row']}]};
 const result=sampleCycle(spec),weeks=cycleWeeks(spec,result);
 assert.equal(weeks.length,4);
 for(const w of weeks)w.sessions.forEach((s,i)=>{
  assert.equal(s.day,spec.days[i].day);
  assert.deepEqual(s.rows.slice(0,2).map(r=>r.name),spec.days[i].primary);
 });
 assert.notEqual(weeks[0].sessions[0].id,weeks[1].sessions[0].id);
 for(const change of [r=>r.sessions.pop(),r=>r.sessions[0].day=2,r=>r.sessions[1].rows[0].name='Other',r=>r.sessions[0].rows[0].targets.pop(),r=>r.sessions[1].rows[0].note='Drafted with AI']){
  const bad=structuredClone(result);change(bad);assert.throws(()=>cycleWeeks(spec,bad));
 }
});
