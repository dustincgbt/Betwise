const test=require('node:test'), assert=require('node:assert/strict');
const line=require('../slip-line-check.js');
const startsAt='2026-12-08T01:15:00.000Z', now=Date.parse(startsAt)-10800000;
const game={id:'12345',league:'football/nfl',startsAt};
const prop={player:'Sample Player',market:'Passing Yards',side:'Over',book:'DraftKings',line:250.5,price:-110};
const pick={name:'Sample Player · Over 250.5 Passing Yards',p:prop.price,lineRef:line.captureProp({game,player:prop.player,quote:prop})};
function result(quotes){return {...line.verifyPropQuote(pick.lineRef,quotes,pick.p,now),validUntil:now+60000};}
test('game review shows original and moved line without substituting',()=>{
  const gamePick={name:'Seattle Seahawks spread -6.5',lineRef:line.clean({
    kind:'spread',league:game.league,event:game.id,competition:'12345',away:'6',home:'26',startsAt,
    provider:'DraftKings',providerId:'100',side:'home',original:-6.5
  })};
  const moved=line.quickPickRow(gamePick,{status:'changed',latest:-7},{now});
  assert.deepEqual([moved.original,moved.latest,moved.label],['-6.5','-7','Line moved']);
  assert.equal(line.quickPickStatus([moved]).clear,false);
  assert.equal(gamePick.lineRef.original,-6.5);
});
test('exact prop odds refresh leaves prior odds and unchanged threshold in the review',()=>{
  const checked=result([{...prop,price:-120}]);
  const next=line.updateExactPropPrice(pick,checked,now);
  const row=line.quickPickRow(pick,checked,{refreshed:true,now});
  assert.equal(next.lineRef.original,pick.lineRef.original);
  assert.deepEqual([row.original,row.originalPrice,row.latest,row.latestPrice,row.label],
    ['Over 250.5','-110','Over 250.5','-120','Odds changed']);
  assert.match(row.note,/Threshold unchanged/);
});
test('alternate thresholds are displayed only as alternatives and never as verified latest exact line',()=>{
  const checked=result([{...prop,line:244.5},{...prop,line:255.5},{...prop,line:249.5,book:'FanDuel'}]);
  const row=line.quickPickRow(pick,checked,{now});
  assert.equal(row.label,'Couldn’t verify');
  assert.equal(row.latest,'Exact line not listed');
  assert.deepEqual(row.alternates.map(q=>q.line),[255.5,244.5]);
  assert.equal(line.updateExactPropPrice(pick,checked,now),null);
  const stale=line.quickPickRow(pick,checked,{now:now+60001});
  assert.deepEqual(stale.alternates,[]);
  assert.equal(stale.label,'Couldn’t verify');
});
test('paired match labels reflect the site feed, not QuickPick acceptance',()=>{
  const row=line.quickPickRow(pick,result([prop]),{now});
  assert.equal(row.label,'Matched in our feed');
  assert.match(line.quickPickStatus([row]).message,/QuickPick and your sportsbook may differ/);
});
