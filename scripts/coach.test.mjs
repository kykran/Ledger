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
