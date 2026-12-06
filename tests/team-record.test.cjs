const test=require('node:test'),assert=require('node:assert/strict');
const {summary,fromTeam,fromStandings,observedDays,nextCheck}=require('../team-record.js');
const H=3600000;
test('record is exact-team overall only, not a home or road split',()=>{
 const data={team:{id:'3',record:{items:[{type:'home',summary:'5-1'},{type:'total',summary:'9-2-1'}]}}};
 assert.equal(fromTeam(data,'3'),'9-2-1');
 assert.equal(fromTeam(data,'4'),'');
 assert.equal(fromTeam({team:{id:'3',record:{items:[{type:'home',summary:'5-1'}]}}},'3'),'');
 assert.equal(summary('3-4-2, 8 PTS'),'3-4-2');
 assert.equal(summary('Unknown'),'');
});
test('prefers official standings W-L-OTL and exact team in nested conferences',()=>{
 const data={children:[{standings:{entries:[{team:{id:'16'},stats:[{name:'wins',value:10},{name:'losses',value:17},{name:'otLosses',value:2},{name:'overall',displayValue:'10-17-2, 22 PTS'}]}]}}]};
 assert.equal(fromStandings(data,'16','hockey/nhl'),'10-17-2');
 assert.equal(fromStandings(data,'17','hockey/nhl'),'');
});
test('retains actual played dates, not cancelled games or another team',()=>{
 const today=new Date(2026,11,6,11).getTime();
 const event=(id,status)=>({date:new Date(2026,11,6,10).toISOString(),competitions:[{status:{type:{name:status}},competitors:[{team:{id}}]}]});
 assert.deepEqual(observedDays([event('3','STATUS_FINAL'),event('4','STATUS_SCHEDULED')],'3',today),['2026-12-06']);
 assert.deepEqual(observedDays([event('3','STATUS_CANCELLED')],'3',today),[]);
});
test('uses two hours on game day, 24 hours otherwise, and moves up at the next game day',()=>{
 const now=new Date(2026,11,6,12).getTime(),checked=now;
 assert.equal(nextCheck({checked,games:['2026-12-06']},now),checked+2*H);
 assert.equal(nextCheck({checked,games:[]},now),checked+24*H);
 assert.equal(nextCheck({checked,games:['2026-12-07']},now),new Date(2026,11,7).getTime());
});
