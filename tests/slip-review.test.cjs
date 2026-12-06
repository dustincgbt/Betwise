const {test}=require('node:test');
const assert=require('node:assert/strict');
const {estimate}=require('../slip-review.js');
test('singles use the amount per pick',()=>{
  const r=estimate([{p:150},{p:-200}],'singles',10);
  assert.deepEqual(r,{total:20,returned:40,profit:20});
});
test('parlay uses one amount and distinct verified games',()=>{
  assert.deepEqual(estimate([{p:100,event:'1'},{p:150,event:'2'}],'parlay',10),{total:10,returned:50,profit:40});
});
test('same-game, manual, mixed-source and one-pick parlays show no estimate',()=>{
  const pick={p:150,event:'1'}, dk={p:100,dk:{offer:{event:'2'}}};
  for(const legs of [[pick,pick],[pick,{p:150}],[pick,dk],[pick]]) {
    assert.equal(typeof estimate(legs,'parlay',10).message,'string');
  }
});
test('empty amount and invalid odds have no estimate',()=>{
  assert.ok(estimate([{p:100}],'singles',NaN).message);
  assert.ok(estimate([{p:0}],'singles',15).message);
});
test('milestones are line-only selections and QuickPick text has no prices',()=>{
 const {milestones,draftPick,quickPickText}=require('../slip-review.js');
 assert.deepEqual(milestones('Passing yards',199),[175,200,225]);
 assert.deepEqual(milestones('Receptions',0),[1,2,3]);
 assert.deepEqual(milestones('Passing yards',NaN),[]);
 const draft=draftPick('Example QB','Passing yards',200,{id:'10',matchup:'Away @ Home'});
 assert.equal(draft.p,null);
 assert.equal(draft.name,'Example QB · 200+ Passing yards');
 assert.equal(quickPickText([draft,{name:'Example WR · Under 50.5 Receiving yards (DraftKings)',p:-110}]),
  'Example QB 200+ Passing yards (Away @ Home)\nExample WR Under 50.5 Receiving yards');
 assert.match(estimate([draft],'singles',10).message,/no sportsbook odds/i);
});
